/**
 * The nonce search finds exactly what the original search found, with far fewer reads. The original
 * (one read per returned block, then bisection) is kept here verbatim as the reference.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Address } from 'viem';
import { recoverMissing, Rpc, RpcError, type FetchLike } from '../src/index';

const hex = (n: number | bigint) => `0x${n.toString(16)}`;
const num = (h: string) => Number(BigInt(h));
const same = (a?: string | null, b?: string | null) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
const SUBJECT = '0x1111111111111111111111111111111111111111' as Address;

async function recoverMissingReference(rpc: Rpc, subject: Address, returned: Set<string>, outBlocks: number[], tip: number, maxCalls: number) {
  let calls = 0;
  const nonceAt = new Map<number, number>();
  const cum = (b: number) => { let lo = 0, hi = outBlocks.length; while (lo < hi) { const m = (lo + hi) >> 1; if (outBlocks[m]! <= b) lo = m + 1; else hi = m; } return lo; };
  const load = async (bs: number[]) => {
    const need = [...new Set(bs)].filter((b) => !nonceAt.has(b));
    calls += Math.ceil(need.length / rpc.batchSize);
    const r = await rpc.batch<string>(need.map((b) => ({ method: 'eth_getTransactionCount', params: [subject, hex(b)] })));
    need.forEach((b, i) => { const v = r[i]; if (!(v instanceof RpcError) && v) nonceAt.set(b, num(v)); });
  };
  const deficit = (b: number) => (b < 0 ? 0 : (nonceAt.get(b) ?? NaN) - cum(b));
  const cps = [...new Set([...outBlocks, tip])].sort((a, b) => a - b);
  await load(cps);
  const blocks: { block: number; k: number }[] = [];
  let unresolved = 0;
  const intervals: [number, number, number, number][] = [];
  let prev = -1;
  for (const c of cps) { if (deficit(c) > deficit(prev)) intervals.push([prev + 1, c, deficit(prev), deficit(c)]); prev = c; }
  const bisect = async (lo: number, hi: number, dl: number, dh: number): Promise<void> => {
    if (!(dh > dl)) return;
    if (lo === hi) { blocks.push({ block: lo, k: dh - dl }); return; }
    if (calls >= maxCalls) { unresolved += dh - dl; return; }
    const mid = Math.floor((lo + hi) / 2);
    calls++;
    await load([mid]);
    const dm = deficit(mid);
    if (!Number.isFinite(dm)) { unresolved += dh - dl; return; }
    await bisect(lo, mid, dl, dm);
    await bisect(mid + 1, hi, dm, dh);
  };
  for (const [lo, hi, dl, dh] of intervals) {
    if (!Number.isFinite(dl) || !Number.isFinite(dh)) { unresolved += Math.max(0, (Number.isFinite(dh) ? dh : 0) - (Number.isFinite(dl) ? dl : 0)); continue; }
    await bisect(lo, hi, dl, dh);
  }
  const found: { tx: any; timestamp: number }[] = [];
  let authorizations = 0;
  const full = await rpc.batch<any>(blocks.map((b) => ({ method: 'eth_getBlockByNumber', params: [hex(b.block), true] })));
  blocks.forEach((b, i) => {
    const blk = full[i];
    if (!blk || blk instanceof RpcError) { unresolved += b.k; return; }
    const mine = (blk.transactions ?? []).filter((t: any) => same(t.from, subject) && !returned.has(t.hash.toLowerCase()));
    for (const t of mine.slice(0, b.k)) found.push({ tx: t, timestamp: num(blk.timestamp) });
    const rest = b.k - Math.min(mine.length, b.k);
    if (rest > 0 && (blk.transactions ?? []).some((t: any) => t.type === '0x4')) authorizations += rest;
    else unresolved += rest;
  });
  return { found, unresolved, authorizations, calls };
}


/** A chain where the subject sent `returned` (in the index) and `missing` (omitted) transactions. */
function chain(returnedBlocks: number[], missingBlocks: number[], _tip: number, lie?: { block: number; by: number }) {
  let counts = 0;
  const fetch: FetchLike = async (_u, init) => {
    const body = JSON.parse(init.body);
    const one = (r: any) => {
      if (r.method === 'eth_getTransactionCount') {
        counts++;
        const b = Number(r.params[1]);
        const n = returnedBlocks.filter((x) => x <= b).length + missingBlocks.filter((x) => x <= b).length + (lie && b >= lie.block ? lie.by : 0);
        return { jsonrpc: "2.0", id: r.id, result: hex(Math.max(0, n)) };
      }
      if (r.method === 'eth_getBlockByNumber') {
        const b = Number(r.params[0]);
        const txs = missingBlocks.map((x, i) => ({ x, i })).filter(({ x }) => x === b).map(({ i }) => ({ hash: `0xm${i}`, from: SUBJECT, type: '0x2' }));
        return { jsonrpc: '2.0', id: r.id, result: { timestamp: hex(b), transactions: txs } };
      }
      throw new Error(r.method);
    };
    const json = Array.isArray(body) ? body.map(one) : one(body);
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => json };
  };
  const rpc = () => new Rpc({ url: 'x', fetch, callsPerSecond: 0, sleep: async () => {} });
  return { rpc, reads: () => { const c = counts; counts = 0; return c; } };
}

const run = async (f: typeof recoverMissing, returnedBlocks: number[], missingBlocks: number[], tip: number, lie?: { block: number; by: number }) => {
  const c = chain(returnedBlocks, missingBlocks, tip, lie);
  const r = await f(c.rpc(), SUBJECT, new Set(returnedBlocks.map((_, i) => `0xr${i}`)), [...returnedBlocks].sort((a, b) => a - b), tip, 1_500);
  return { found: r.found.map((x) => x.tx.hash).sort(), unresolved: r.unresolved, reads: c.reads() };
};

/** Deterministic pseudo-random numbers, so a failure always reproduces. */
const rng = (seed: number) => () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);

test('nonce search: same transactions as the original, on 300 random histories', async () => {
  const r = rng(42);
  for (let k = 0; k < 300; k++) {
    const tip = 1_000 + Math.floor(r() * 2_000_000);
    const nRet = Math.floor(r() * 200);
    const nMiss = Math.floor(r() * 6);
    const returned = Array.from({ length: nRet }, () => Math.floor(r() * (tip + 1)));
    const missing = Array.from({ length: nMiss }, () => (r() < 0.2 && returned.length ? returned[Math.floor(r() * returned.length)]! : Math.floor(r() * (tip + 1))));
    const a = await run(recoverMissingReference, returned, missing, tip);
    const b = await run(recoverMissing, returned, missing, tip);
    assert.deepEqual(b.found, a.found, `history ${k}`);
    assert.equal(b.unresolved, a.unresolved, `history ${k}`);
    assert.deepEqual(b.found, missing.map((_, i) => `0xm${i}`).sort(), `history ${k} finds every omitted transaction`);
  }
});

test('nonce search: a provider that contradicts itself falls back to the original method, with the same result', async () => {
  const r = rng(7);
  for (let k = 0; k < 100; k++) {
    const tip = 100_000;
    const returned = Array.from({ length: 50 }, () => Math.floor(r() * tip));
    const missing = Array.from({ length: 2 }, () => Math.floor(r() * tip));
    const lie = { block: Math.floor(r() * tip), by: r() < 0.5 ? -3 : 5 };
    const a = await run(recoverMissingReference, returned, missing, tip, lie);
    const b = await run(recoverMissing, returned, missing, tip, lie);
    assert.deepEqual(b.found, a.found, `history ${k}`);
    assert.equal(b.unresolved, a.unresolved, `history ${k}`);
  }
});

test('nonce search: reads grow with omitted transactions, not with history size', async () => {
  // shaped like the Poisoning-case example: about 140 returned blocks, 3 omitted transactions
  const returned = Array.from({ length: 141 }, (_, i) => 30_000_000 + i * 200_000);
  const missing = [30_050_000, 45_000_123, 57_999_999];
  const a = await run(recoverMissingReference, returned, missing, 58_100_000);
  const b = await run(recoverMissing, returned, missing, 58_100_000);
  assert.deepEqual(b.found, a.found);
  assert.ok(a.reads > 141, `original reads every returned block (${a.reads})`);
  assert.ok(b.reads < a.reads / 2, `new search: ${b.reads} reads vs ${a.reads}`);
});
