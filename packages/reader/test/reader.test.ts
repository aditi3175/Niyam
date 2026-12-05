import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readHistory, approvalLogs, Rpc, CoverageError, kindOf, historyFingerprint, estimateCalls, SCAN_PHASES, INTERNAL_NOT_COVERED, type FetchLike } from '../src/index';

const SUBJECT = '0x1111111111111111111111111111111111111111';
const PAYEE = '0x2222222222222222222222222222222222222222';
const ROUTER = '0x3333333333333333333333333333333333333333';
const TOKEN = '0x4444444444444444444444444444444444444444';
const SPENDER = '0x5555555555555555555555555555555555555555';
const SPOOF = '0x2222aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa2222';
const TIP = 1_000_000;
const hex = (n: number | bigint) => `0x${n.toString(16)}`;
const pad = (a: string) => `0x${a.slice(2).toLowerCase().padStart(64, '0')}`;
const APPROVAL = '0x8c5be1e5ebec7d5bd14f71427d1e84f3dd0314c0f7b2291e5b200ac8c7c3b925';

interface FakeOpts { freeTier?: boolean; reverted?: boolean; nonce?: number; logsFailBelowSpan?: number; logsAlwaysFail?: [number, number]; throttleFirst?: number; transfersFail?: boolean }

/** A fake Alchemy endpoint: enough of eth_* and alchemy_getAssetTransfers to drive readHistory. */
function fakeAlchemy(o: FakeOpts = {}) {
  let throttled = 0;
  const log = { getLogs: [] as [number, number][] };
  const tx = (hash: string, from: string, to: string, value: bigint, category: string, block: number, extra: any = {}) => ({
    uniqueId: `${hash}:${category}:${to}`, hash, from: from.toLowerCase(), to: to.toLowerCase(), category, blockNum: hex(block),
    rawContract: { value: hex(value), address: extra.token ?? null, decimal: extra.token ? '0x6' : null }, asset: extra.token ? 'USDC' : 'ETH',
    metadata: { blockTimestamp: new Date((1_700_000_000 + block) * 1000).toISOString() },
  });
  const out = [
    tx('0xa1', SUBJECT, PAYEE, 10n ** 16n, 'external', 100),
    tx('0xa2', SUBJECT, PAYEE, 2n * 10n ** 16n, 'external', 200),
    tx('0xa3', SUBJECT, ROUTER, 0n, 'external', 300),
  ];
  const inbound = [
    tx('0xb1', SPOOF, SUBJECT, 0n, 'erc20', 400, { token: TOKEN }), // zero-value spoof, must be kept
    tx('0xb2', PAYEE, SUBJECT, 5n, 'external', 500),
  ];
  const handle = (m: string, p: any[]): any => {
    switch (m) {
      case 'eth_chainId': return hex(8453);
      case 'eth_blockNumber': return hex(TIP);
      case 'eth_getBalance': return hex(10n ** 18n);
      case 'eth_getTransactionCount': {
        if (!o.reverted) return hex(o.nonce ?? 3);
        const b = p[1] === 'latest' ? TIP : Number(p[1]);
        return hex(out.filter((t) => Number(t.blockNum) <= b).length + (b >= 250 ? 1 : 0)); // one reverted tx in block 250
      }
      case 'eth_getCode': return [ROUTER, TOKEN, SPENDER].includes(p[0].toLowerCase()) ? '0x6080' : '0x';
      case 'alchemy_getAssetTransfers': {
        if (o.transfersFail) return { __error: { code: -32000, message: 'upstream down' } };
        assert.equal(p[0].excludeZeroValue, false, 'zero-value transfers must be requested');
        return { transfers: p[0].fromAddress ? out : inbound };
      }
      case 'eth_getLogs': {
        const from = Number(p[0].fromBlock), to = Number(p[0].toBlock);
        log.getLogs.push([from, to]);
        if (o.freeTier && to - from + 1 > 10) return { __http: 400, __error: { code: -32600, message: 'Under the Free tier plan, you can make eth_getLogs requests with up to a 10 block range.' } };
        if (o.logsAlwaysFail && from <= o.logsAlwaysFail[1] && to >= o.logsAlwaysFail[0] && to - from + 1 <= 10_000) return { __error: { code: -32602, message: 'chunk refused' } };
        if (o.logsFailBelowSpan !== undefined && to - from + 1 > o.logsFailBelowSpan) return { __error: { code: -32602, message: 'block range too large' } };
        if (o.logsAlwaysFail && to - from + 1 > 10_000) return { __error: { code: -32602, message: 'block range too large' } };
        return from <= 600 && to >= 600 ? [{ address: TOKEN, topics: [APPROVAL, pad(SUBJECT), pad(SPENDER)], blockNumber: hex(600), transactionHash: '0xc1' }] : [];
      }
      case 'eth_getTransactionByHash': {
        const t = out.find((x) => x.hash === p[0]);
        return t ? { hash: t.hash, to: t.to, blockNumber: t.blockNum, value: t.rawContract.value, input: t.to === ROUTER.toLowerCase() ? '0x3593564c' + '00'.repeat(32) : '0x' } : null;
      }
      case 'eth_getTransactionReceipt': {
        if (p[0] === '0xa9') return { status: '0x0', logs: [] };
        // the router tx also granted an approval (Approval event in its receipt)
        return { status: '0x1', logs: p[0] === '0xa3' ? [{ address: TOKEN, topics: [APPROVAL, pad(SUBJECT), pad(SPENDER)], blockNumber: hex(300), transactionHash: '0xa3' }] : [] };
      }
      case 'eth_call': return pad(hex(2n ** 256n - 1n)); // unlimited allowance
      case 'eth_getBlockByNumber':
        if (p[1] === true && Number(p[0]) === 250 && o.reverted) return { timestamp: hex(1_700_000_250), transactions: [{ hash: '0xa9', from: SUBJECT.toLowerCase(), to: ROUTER.toLowerCase(), value: '0x0', input: '0xdeadbeef', blockNumber: hex(250), type: '0x2' }] };
        return { timestamp: hex(1_700_000_600), transactions: [] };
      default: throw new Error(`fake: unhandled ${m}`);
    }
  };
  let http = 200;
  const one = (r: any) => { const v = handle(r.method, r.params); if (v?.__http) http = v.__http; return v?.__error ? { jsonrpc: '2.0', id: r.id, error: v.__error } : { jsonrpc: '2.0', id: r.id, result: v }; };
  const fetch: FetchLike = async (_url, init) => {
    if (o.throttleFirst && throttled < o.throttleFirst) { throttled++; return { ok: false, status: 429, headers: { get: () => null }, json: async () => ({}) }; }
    const body = JSON.parse(init.body);
    http = 200;
    const json = Array.isArray(body) ? body.map(one) : one(body);
    const status = http;
    return { ok: status < 400, status, headers: { get: () => null }, json: async () => json };
  };
  return { fetch, log };
}

const fast = { rpc: { sleep: async () => {}, callsPerSecond: 0 } };

test('reads transfers in both directions, keeps zero-value inbound spoofs, and confirms approvals with allowance()', async () => {
  const { fetch } = fakeAlchemy();
  const h = await readHistory(SUBJECT, 'base', { apiKey: 'k', fetch, ...fast });
  assert.equal(h.transfers.length, 5);
  const spoof = h.transfers.find((t) => t.hash === '0xb1')!;
  assert.equal(spoof.value, '0'); assert.equal(spoof.direction, 'in'); assert.equal(spoof.kind, 'erc20');
  assert.equal(h.counterparties[PAYEE as `0x${string}`], 'eoa');
  assert.equal(h.counterparties['0x3333333333333333333333333333333333333333'], 'contract');
  assert.deepEqual(h.calls.map((c) => [c.to.toLowerCase(), c.selector]), [[ROUTER, '0x3593564c']]);
  assert.equal(h.approvals.length, 1); assert.equal(h.approvals[0]!.unlimited, true);
  assert.equal(h.coverage.complete, true);
  assert.ok(h.coverage.notes.includes(INTERNAL_NOT_COVERED));
});

test('nonce mismatch is recorded as an explicit coverage gap, not ignored', async () => {
  const { fetch } = fakeAlchemy({ nonce: 7 });
  const h = await readHistory(SUBJECT, 'base', { apiKey: 'k', fetch, ...fast });
  assert.equal(h.coverage.complete, false);
  assert.equal(h.coverage.gaps[0]!.source, 'nonce');
});

test('a transfer page that fails throws CoverageError instead of returning a partial history', async () => {
  const { fetch } = fakeAlchemy({ transfersFail: true });
  await assert.rejects(readHistory(SUBJECT, 'base', { apiKey: 'k', fetch, ...fast }), CoverageError);
});

test('getLogs splits ranges the provider refuses and still covers [0, tip]', async () => {
  const { fetch, log } = fakeAlchemy({ logsFailBelowSpan: 300_000 });
  const rpc = new Rpc({ url: 'x', fetch, sleep: async () => {} });
  const r = await approvalLogs(rpc, SUBJECT, TIP, 10_000, 400);
  assert.equal(r.gaps.length, 0);
  assert.equal(r.logs.length, 1);
  const ok = log.getLogs.filter(([f, t]) => t - f + 1 <= 300_000).sort((a, b) => a[0] - b[0]);
  assert.equal(ok[0]![0], 0); assert.equal(ok.at(-1)![1], TIP);
  for (let i = 1; i < ok.length; i++) assert.equal(ok[i]![0], ok[i - 1]![1] + 1, 'chunks are contiguous');
});

test('a getLogs chunk that keeps failing becomes a coverage gap, and the history is marked incomplete', async () => {
  const { fetch } = fakeAlchemy({ logsAlwaysFail: [700_000, 705_000] });
  const h = await readHistory(SUBJECT, 'base', { apiKey: 'k', fetch, ...fast });
  assert.equal(h.coverage.complete, false);
  const g = h.coverage.gaps.filter((x) => x.source === 'approvals');
  assert.ok(g.length >= 1);
  assert.ok(g.every((x) => x.fromBlock <= 705_000 && x.toBlock >= 700_000));
});

test('call budget exhaustion is a gap too', async () => {
  const { fetch } = fakeAlchemy({ logsFailBelowSpan: 1 });
  const rpc = new Rpc({ url: 'x', fetch, sleep: async () => {} });
  const r = await approvalLogs(rpc, SUBJECT, TIP, 10_000, 5);
  assert.ok(r.gaps.length > 0);
  assert.ok(r.gaps.some((g) => g.reason.includes('budget')));
});

test('retries HTTP 429 with backoff and then succeeds', async () => {
  const { fetch } = fakeAlchemy({ throttleFirst: 3 });
  const sleeps: number[] = [];
  const h = await readHistory(SUBJECT, 'base', { apiKey: 'k', fetch, rpc: { callsPerSecond: 0, sleep: async (ms) => { sleeps.push(ms); } } });
  assert.equal(h.transfers.length, 5);
  assert.equal(sleeps.length, 3);
  assert.ok(sleeps[2]! > sleeps[0]!, 'backoff grows');
});

test('free tier: getLogs range limit (HTTP 400 body) switches to receipt-derived approvals, stated in coverage', async () => {
  const { fetch, log } = fakeAlchemy({ freeTier: true });
  const h = await readHistory(SUBJECT, 'base', { apiKey: 'k', fetch, ...fast });
  assert.equal(h.coverage.approvalSource, 'receipts');
  assert.equal(log.getLogs.length, 1, 'one probe, no 100k-call scan');
  assert.equal(h.approvals.length, 1);
  assert.equal(h.approvals[0]!.spender.toLowerCase(), SPENDER);
  assert.ok(h.coverage.notes.some((n) => /permit signature/.test(n)));
  assert.equal(h.coverage.complete, true);
});

test('a reverted transaction omitted by the transfer index is located through the nonce and becomes a failed call', async () => {
  const { fetch } = fakeAlchemy({ reverted: true });
  const h = await readHistory(SUBJECT, 'base', { apiKey: 'k', fetch, ...fast });
  assert.equal(h.nonce, 4);
  assert.equal(h.coverage.complete, true, JSON.stringify(h.coverage.gaps));
  const c = h.calls.find((x) => x.hash === '0xa9')!;
  assert.equal(c.success, false); assert.equal(c.selector, '0xdeadbeef');
  assert.ok(h.coverage.notes.some((n) => /located through the nonce/.test(n)));
});

test('kindOf: EOA, contract, EIP-7702 delegation', () => {
  assert.equal(kindOf('0x'), 'eoa');
  assert.equal(kindOf('0x6080604052'), 'contract');
  assert.equal(kindOf(`0xef0100${'ab'.repeat(20)}`), 'delegated-eoa');
});

test('historyFingerprint: the nonce and the latest transfer each direction decide it; one round trip, no getLogs', async () => {
  let requests = 0;
  const stub = (nonce: number, outBlock: number | null, inBlock: number | null) => (async (_u: string, init: any) => {
    requests++;
    const body = JSON.parse(init.body);
    const one = (r: any) => {
      if (r.method === 'eth_getLogs') throw new Error('getLogs must not be called');
      const blk = (b: number | null) => ({ transfers: b === null ? [] : [{ blockNum: '0x' + b.toString(16) }] });
      const result = r.method === 'eth_blockNumber' ? '0x64'
        : r.method === 'eth_getTransactionCount' ? '0x' + nonce.toString(16)
        : blk(r.params[0].fromAddress ? outBlock : inBlock);
      if (r.method === 'alchemy_getAssetTransfers') { assert.equal(r.params[0].order, 'desc'); assert.equal(r.params[0].excludeZeroValue, false); }
      return { jsonrpc: '2.0', id: r.id, result };
    };
    const json = Array.isArray(body) ? body.map(one) : one(body);
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => json };
  }) as any;
  const o = (f: any) => ({ apiKey: 'k', fetch: f, rpc: { sleep: async () => {}, callsPerSecond: 0 } });
  const fp = async (...a: [number, number | null, number | null]) => (await historyFingerprint(SUBJECT, 'base', o(stub(...a)))).fingerprint;
  const base = await fp(3, 90, 80);
  assert.equal(requests, 1, 'one batched request');
  assert.equal(await fp(3, 90, 80), base, 'same history, same fingerprint');
  assert.notEqual(await fp(4, 90, 80), base, 'a reverted tx or approval moves the nonce');
  assert.notEqual(await fp(3, 95, 80), base, 'a new outbound transfer');
  assert.notEqual(await fp(3, 90, 99), base, 'a new inbound transfer, a dust or poisoning one included');
  assert.equal(await fp(0, null, null), '0:-1:-1', 'an empty history still has one');
  await assert.rejects(historyFingerprint(SUBJECT, 'toString' as any, o(stub(3, 90, 80))));
});

test('progress: every phase is reported once, in order, and the history is unchanged by listening', async () => {
  const seen: string[] = [];
  const a = await readHistory(SUBJECT, 'base', { apiKey: 'k', fetch: fakeAlchemy({ reverted: true }).fetch, ...fast, onProgress: (p) => seen.push(p) });
  const b = await readHistory(SUBJECT, 'base', { apiKey: 'k', fetch: fakeAlchemy({ reverted: true }).fetch, ...fast });
  assert.deepEqual(seen, [...SCAN_PHASES]);
  const strip = (h: any) => ({ ...h, fetchedAt: '' });
  assert.deepEqual(strip(a), strip(b));
});

test('a history estimated too large is refused before the slow phases, with the estimate', async () => {
  const seen: string[] = [];
  const e = await readHistory(SUBJECT, 'base', { apiKey: 'k', fetch: fakeAlchemy().fetch, ...fast, maxEstimatedCalls: 5, onProgress: (p) => seen.push(p) }).then(() => null, (x) => x);
  assert.ok(e instanceof CoverageError && e.tooLarge && e.tooLarge.estimatedCalls > 5, String(e));
  assert.deepEqual(seen, ['transfers'], 'refused right after the transfers, before any slow phase');
  assert.ok(estimateCalls({ outbound: 1425, nonce: 1476, contract: false, counterparties: 120, pulls: 0, tip: 66_000_000 }) < 6_000);
});
