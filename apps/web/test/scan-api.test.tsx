/**
 * /api/scan never hands the provider key to the caller. Two paths once did: an inherited network name (`toString`,
 * `__proto__`) passed the network check and built a URL with the key in it, and the 502 reply echoed the raw error
 * message, URL included. The route is called directly here with a fake key; nothing touches the network.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { POST } from '../app/api/scan/route';
import { LIVE_SCANS_PER_WINDOW, RATE_LIMIT_MESSAGE, WINDOW_MS, takeLiveScan } from '../app/api/scan/limit';
import { runScan, ScanErrorBox, ADDRESS_MESSAGE, type ScanError } from '../app/scan-form';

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

test('rate limit: 8 live scans per IP per 10 minutes; memory-cache hits are free; other IPs unaffected', async () => {
  process.env.ALCHEMY_API_KEY = FAKE_KEY;
  const realFetch = globalThis.fetch;
  globalThis.fetch = quietProvider().fetch;
  const from = (ip: string, address: string) => POST(new Request('http://localhost/api/scan', { method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': `${ip}, 10.0.0.1` }, body: JSON.stringify({ address, network: 'base' }) }));
  const addr = (i: number) => `0x${(0xbeef00 + i).toString(16).padStart(40, '0')}`;
  try {
    for (let i = 0; i < LIVE_SCANS_PER_WINDOW; i++) assert.equal((await from('203.0.113.7', addr(i))).status, 200, `live scan ${i + 1}`);
    const over = await from('203.0.113.7', addr(99));
    assert.equal(over.status, 429);
    assert.deepEqual(await over.json(), { error: RATE_LIMIT_MESSAGE, rateLimited: true });
    assert.equal((await from('203.0.113.7', addr(0))).status, 200, 'a memory-cache hit is not charged');
    assert.equal((await from('198.51.100.2', addr(99))).status, 200, 'the limit is per IP (first x-forwarded-for entry)');
  } finally {
    globalThis.fetch = realFetch;
    delete process.env.ALCHEMY_API_KEY;
  }
});

test('rate limit: the window slides', () => {
  const t0 = 1_000_000;
  for (let i = 0; i < LIVE_SCANS_PER_WINDOW; i++) assert.ok(takeLiveScan('192.0.2.9', t0 + i));
  assert.equal(takeLiveScan('192.0.2.9', t0 + WINDOW_MS - 1), false);
  assert.ok(takeLiveScan('192.0.2.9', t0 + WINDOW_MS), 'the oldest scan has left the window');
});

test('the page shows a 429 calmly: its own title, the message, no Try again', async () => {
  const body = `${JSON.stringify({ phase: 'fingerprint' })}\n${JSON.stringify({ error: RATE_LIMIT_MESSAGE, status: 429, rateLimited: true })}\n`;
  const fake = (async () => new Response(body, { status: 200, headers: { 'content-type': 'application/x-ndjson' } })) as unknown as typeof fetch;
  const out = await runScan(ADDRESS, 'base', { fetch: fake });
  assert.ok(!out.ok && out.error.rateLimited);
  const html = renderToStaticMarkup(<ScanErrorBox error={(out as { ok: false; error: ScanError }).error} onRetry={() => {}} />);
  assert.match(html, /Live scans are paused for a few minutes\./);
  assert.ok(html.includes('open one of the pre-scanned examples'));
  assert.doesNotMatch(html, /Try again</);
});

/** Every error state, as runScan builds it from what the server (or the network) answered, reads with its own title. */
test('every scan error state: the title and message it shows', async () => {
  const respond = (body: string, status: number, type = 'application/json') => (async () => new Response(body, { status, headers: { 'content-type': type } })) as unknown as typeof fetch;
  const box = async (f: typeof fetch) => {
    const out = await runScan(ADDRESS, 'base', { fetch: f });
    assert.ok(!out.ok);
    const html = renderToStaticMarkup(<ScanErrorBox error={out.error} onRetry={() => {}} />);
    return { html, t: html.replace(/<[^>]+>/g, ' ').replace(/&#x27;|&rsquo;/g, '’').replace(/\s+/g, ' ') };
  };
  // 400 from the route for a malformed address: same text as the page's own check
  const bad = await POST(new Request('http://x/api/scan', { method: 'POST', body: JSON.stringify({ address: '0x1234', network: 'base' }) }) as any);
  assert.equal((await bad.json()).error, ADDRESS_MESSAGE, 'the route and the page share one message');
  const cases: [string, typeof fetch, RegExp, boolean][] = [
    ['400 address', respond(JSON.stringify({ error: ADDRESS_MESSAGE }), 400), /That isn’t an address\. Enter a 0x-prefixed/, false],
    ['400 other', respond(JSON.stringify({ error: 'Unknown network foo.' }), 400), /That address can’t be scanned\. Unknown network foo\./, false],
    ['429', respond(JSON.stringify({ error: RATE_LIMIT_MESSAGE, rateLimited: true }), 429), /Live scans are paused for a few minutes\./, false],
    ['504 platform', respond('<html>timeout</html>', 504, 'text/html'), /The scan took too long\. The live scan took too long and was stopped\./, true],
    ['502 platform', respond('<html>bad gateway</html>', 502, 'text/html'), /The scan didn’t finish\. The scan service returned an error\. Try again, or open a pre-scanned example\./, true],
    ['502 from the route', respond(JSON.stringify({ error: 'The history provider failed. Try again in a minute.' }), 502), /The scan didn’t finish\. The history provider failed/, true],
    ['offline', (async () => { throw new TypeError('Failed to fetch'); }) as unknown as typeof fetch, /The scan didn’t finish\. Could not reach the scan service\. Check your connection, then try again\./, true],
  ];
  for (const [name, f, re, retry] of cases) {
    const { html, t } = await box(f);
    assert.match(t, re, name);
    assert.equal(/>Try again<\/button>/.test(html), retry, `${name}: Try again button`);
  }
});
