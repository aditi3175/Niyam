/**
 * /api/scan never hands the provider key to the caller. Two paths once did: an inherited network name (`toString`,
 * `__proto__`) passed the network check and built a URL with the key in it, and the 502 reply echoed the raw error
 * message, URL included. The route is called directly here with a fake key; nothing touches the network.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { POST } from '../app/api/scan/route';

const FAKE_KEY = 'alch_TEST_never_a_real_key_0123456789';
const ADDRESS = '0xf8a3079F8CE0882725C12B17AAC36680a47925a8';
const call = (body: unknown) => POST(new Request('http://localhost/api/scan', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }));

test('inherited names are not networks: 400, and the key is never in the reply', async () => {
  process.env.ALCHEMY_API_KEY = FAKE_KEY;
  for (const network of ['toString', '__proto__', 'constructor', 'hasOwnProperty', 'valueOf']) {
    const res = await call({ address: ADDRESS, network });
    const text = await res.text();
    assert.equal(res.status, 400, `${network}: ${text}`);
    assert.ok(!text.includes(FAKE_KEY) && !/alch_/.test(text), `${network}: the key leaked`);
  }
});

test('a provider failure answers a fixed message: the raw error, which can carry the URL and key, stays server-side', async () => {
  process.env.ALCHEMY_API_KEY = FAKE_KEY;
  const realFetch = globalThis.fetch, realError = console.error;
  // the worst case: the failure message quotes the full request URL, key included
  globalThis.fetch = (async (url: string) => { throw new Error(`Failed to fetch ${url}`); }) as typeof fetch;
  console.error = () => {};
  try {
    const res = await call({ address: ADDRESS, network: 'base' });
    const text = await res.text();
    assert.equal(res.status, 502, text);
    assert.ok(!text.includes(FAKE_KEY) && !/alch_/.test(text), 'the key leaked');
    assert.match(JSON.parse(text).error, /^Scan failed: /);
  } finally {
    globalThis.fetch = realFetch; console.error = realError;
    delete process.env.ALCHEMY_API_KEY;
  }
});

/** A quiet history on a fake provider: no transfers, nonce 0. Enough for a whole scan. */
const quietProvider = () => {
  let requests = 0;
  const fake = (async (_u: string, init: { body: string }) => {
    requests++;
    const body = JSON.parse(init.body);
    const one = (r: { id: number; method: string }) => {
      const result = ({ eth_chainId: '0x2105', eth_blockNumber: '0x64', eth_getBalance: '0x0', eth_getTransactionCount: '0x0', eth_getCode: '0x', eth_getLogs: [], alchemy_getAssetTransfers: { transfers: [] } } as Record<string, unknown>)[r.method];
      if (result === undefined) throw new Error(`fake: unhandled ${r.method}`);
      return { jsonrpc: '2.0', id: r.id, result };
    };
    const json = Array.isArray(body) ? body.map(one) : one(body);
    return new Response(JSON.stringify(json), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as typeof globalThis.fetch;
  return { fetch: fake, requests: () => requests };
};

const streamed = async (address: string) => {
  const res = await POST(new Request('http://localhost/api/scan', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/x-ndjson' }, body: JSON.stringify({ address, network: 'base' }) }));
  assert.match(res.headers.get('content-type') ?? '', /ndjson/);
  return (await res.text()).trim().split('\n').map((l) => JSON.parse(l));
};

test('streamed scan: each real step in order, then the rulebook; the repeat is served from cache', async () => {
  process.env.ALCHEMY_API_KEY = FAKE_KEY;
  const realFetch = globalThis.fetch;
  const p = quietProvider();
  globalThis.fetch = p.fetch;
  try {
    const addr = '0x00000000000000000000000000000000000a11ce';
    const first = await streamed(addr);
    assert.deepEqual(first.slice(0, -1).map((e) => e.phase), ['fingerprint', 'transfers', 'missing', 'counterparties', 'calls', 'approvals', 'rules']);
    const r = first.at(-1).result;
    assert.equal(r.subject.toLowerCase(), addr);
    assert.equal(r.cache.hit, false);
    // outside Next there is no data cache: the scan still answers, it just is not stored there
    assert.equal(r.cache.stored, false);
    const before = p.requests();
    const again = await streamed(addr);
    assert.deepEqual(again.slice(0, -1).map((e) => e.phase), ['fingerprint', 'cached']);
    assert.equal(again.at(-1).result.cache.hit, true);
    assert.equal(p.requests() - before, 1, 'a repeat costs one fingerprint request');
  } finally {
    globalThis.fetch = realFetch;
    delete process.env.ALCHEMY_API_KEY;
  }
});

test('streamed scan: a provider failure ends the stream with the fixed message, key never included', async () => {
  process.env.ALCHEMY_API_KEY = FAKE_KEY;
  const realFetch = globalThis.fetch, realError = console.error;
  globalThis.fetch = (async (url: string) => { throw new Error(`Failed to fetch ${url}`); }) as typeof fetch;
  console.error = () => {};
  try {
    const ev = await streamed(ADDRESS);
    const last = ev.at(-1);
    assert.equal(last.status, 502);
    assert.match(last.error, /^Scan failed: /);
    assert.ok(!JSON.stringify(ev).includes(FAKE_KEY));
  } finally {
    globalThis.fetch = realFetch; console.error = realError;
    delete process.env.ALCHEMY_API_KEY;
  }
});
