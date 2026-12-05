/**
 * POST /api/scan { address, network } → Rulebook.
 *
 * Server only. ALCHEMY_API_KEY is the one key read here, from the
 * environment or the repo-root .env — never NEXT_PUBLIC_, never sent to the browser, and the proof script's
 * private keys in the same file are never loaded.
 *
 * Cache: keyed by (chain, address) and stamped with the block it covers. A repeat scan first asks the provider
 * whether anything touched the address after that block (four cheap calls); if nothing did, the cached
 * rulebook is served for the new latest block instead of re-reading the whole history.
 */
import { NextResponse } from 'next/server';
import { NETWORKS, type NetworkKey } from '@niyam/config';
import { readEnvKey } from '@niyam/config/server-env';
import { readHistory, hasActivitySince, CoverageError } from '@niyam/reader';
import { authorRulebook, type Rulebook } from '@niyam/author';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// Vercel Hobby with Fluid compute (on by default) allows up to 300 s; 60 s is a deliberate cap so a judge never
// waits minutes. Histories that need longer get a plain timeout message and the pre-scanned examples.
export const maxDuration = 60;
/** Answer with a plain JSON timeout a little before the platform kills the function and sends its own HTML 504. */
const ANSWER_BY_MS = 55_000;

type Entry = { rb: Rulebook; tip: number; at: number };
const g = globalThis as unknown as { __niyamScanCache?: Map<string, Entry>; __niyamInflight?: Map<string, Promise<Rulebook>> };
const cache = (g.__niyamScanCache ??= new Map());
const inflight = (g.__niyamInflight ??= new Map());
const CACHE_MAX = 200;

export async function POST(req: Request) {
  let body: { address?: string; network?: string };
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Body must be JSON.' }, { status: 400 }); }
  const address = String(body.address ?? '').trim();
  const network = String(body.network ?? 'base') as NetworkKey;
  if (!/^0x[0-9a-fA-F]{40}$/.test(address)) return NextResponse.json({ error: 'Enter a 0x-prefixed, 40-hex-character address.' }, { status: 400 });
  // an own key only: `in` would also accept inherited names (toString, __proto__) and build a URL from them
  if (!Object.hasOwn(NETWORKS, network)) return NextResponse.json({ error: `Unknown network ${network.slice(0, 40)}.` }, { status: 400 });

  const apiKey = readEnvKey('ALCHEMY_API_KEY');
  if (!apiKey) return NextResponse.json({ error: 'The live scan is not configured on this server (ALCHEMY_API_KEY is missing).' }, { status: 503 });

  const key = `${NETWORKS[network].chainId}:${address.toLowerCase()}`;
  try {
    const hit = cache.get(key);
    if (hit) {
      const { active, tip } = await hasActivitySince(address, network, hit.tip, { apiKey });
      if (!active) return NextResponse.json({ ...hit.rb, cache: { hit: true, coveredBlock: hit.tip, checkedBlock: tip } });
    }
    let p = inflight.get(key);
    if (!p) {
      p = (async () => {
        const h = await readHistory(address, network, { apiKey });
        // Deterministic: computed evidence, fixed thresholds, look-alike detection. No model; rationales are template text.
        const rb = authorRulebook(h, { now: Math.floor(Date.now() / 1000) });
        if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!);
        cache.set(key, { rb, tip: h.tipBlock, at: Date.now() });
        return rb;
      })().finally(() => inflight.delete(key));
      inflight.set(key, p);
    }
    const rb = await Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), ANSWER_BY_MS).unref?.())]);
    if (!rb) return NextResponse.json({ error: 'The live scan took too long and was stopped. Large histories can exceed the time this server allows.', timeout: true }, { status: 504 });
    return NextResponse.json({ ...rb, cache: { hit: false, coveredBlock: rb.tipBlock, checkedBlock: rb.tipBlock } });
  } catch (e) {
    // Coverage messages are Niyam's own sentences, but one can quote a provider message: never let the key through.
    if (e instanceof CoverageError) return NextResponse.json({ error: e.message.split(apiKey).join('…'), gaps: e.gaps, coverageError: true }, { status: 422 });
    // Anything else stays in the server log only: a raw fetch or provider message can carry the request URL, key included.
    console.error('[scan]', e);
    return NextResponse.json({ error: 'Scan failed: the history provider could not be read. Try again, or open one of the examples.' }, { status: 502 });
  }
}
