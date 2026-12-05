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
