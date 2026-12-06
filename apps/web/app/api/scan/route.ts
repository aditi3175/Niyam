/**
 * POST /api/scan { address, network } → Rulebook.
 *
 * Server only. ALCHEMY_API_KEY is the one key read here, from the
 * environment or the repo-root .env — never NEXT_PUBLIC_, never sent to the browser, and the proof script's
 * private keys in the same file are never loaded.
 *
 * Answers plain JSON by default. With `Accept: application/x-ndjson` it streams one JSON object per line:
 * `{"phase": …}` as each real step of the scan starts, then `{"result": rulebook}` or `{"error": …, "status": n}`.
 *
 * Cache: keyed by (chain, address, fingerprint), where the fingerprint is the address's nonce and the block of
 * its latest transfer each way (one cheap request). Same fingerprint, same history: the stored rulebook is
 * served. Two layers: this instance's memory, then Next's data cache, which Vercel keeps across instances.
 * A rulebook too large for one cache entry is returned and simply not stored; the cache never fails a scan.
 */
import { NextResponse } from 'next/server';
import { unstable_cache } from 'next/cache';
import { NETWORKS, type NetworkKey } from '@niyam/config';
import { readEnvKey } from '@niyam/config/server-env';
import { readHistory, historyFingerprint, CoverageError, type ScanPhase } from '@niyam/reader';
import { authorRulebook, type Rulebook } from '@niyam/author';
import { clientIp, takeLiveScan, RATE_LIMIT_MESSAGE } from './limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// Vercel Hobby with Fluid compute allows up to 300 s. Large histories (thousands of transactions) need minutes on
// the provider's free tier; the page shows each step meanwhile, and the result is cached once computed.
export const maxDuration = 300;
/** Answer with a plain timeout a little before the platform kills the function and sends its own HTML 504. */
const ANSWER_BY_MS = 280_000;
/** Provider pacing, in JSON-RPC calls per second (measured clean on the free tier; see docs/redesign/PLAN.md). */
const CALLS_PER_SECOND = 20;
/** A history estimated above this many calls cannot finish in time: refused up front, in seconds, not minutes. */
const MAX_ESTIMATED_CALLS = CALLS_PER_SECOND * 260;
/** Vercel's data cache holds at most 2 MB per entry; leave room for its own wrapping. */
const CACHE_ENTRY_LIMIT = 1_900_000;
const CACHE_SECONDS = 60 * 60 * 24 * 30;

export type ScanEvent = { phase: ScanPhase | 'fingerprint' | 'rules' | 'cached' } | { result: Rulebook & { cache: CacheInfo } } | { error: string; status: number; [k: string]: unknown };
type CacheInfo = { hit: boolean; coveredBlock: number; checkedBlock: number; stored?: boolean };

const g = globalThis as unknown as { __niyamScanCache?: Map<string, Rulebook>; __niyamInflight?: Map<string, Promise<Scanned>> };
const memory = (g.__niyamScanCache ??= new Map());
const inflight = (g.__niyamInflight ??= new Map());
const MEMORY_MAX = 200;

type Scanned = { rb: Rulebook; fresh: boolean; stored: boolean };

/** Run `compute` through Next's data cache. Too big to store, or no cache available: still return the scan. */
async function throughDataCache(key: string[], compute: () => Promise<Rulebook>): Promise<Scanned> {
  let computed: Promise<Rulebook> | undefined;
  const run = () => (computed ??= compute());
  let fresh = false, tooBig: Rulebook | undefined;
  try {
    const rb = await unstable_cache(async () => {
      fresh = true;
      const r = await run();
      if (Buffer.byteLength(JSON.stringify(r)) > CACHE_ENTRY_LIMIT) { tooBig = r; throw new Error('too large to cache'); }
      return r;
    }, key, { revalidate: CACHE_SECONDS })();
    return { rb, fresh, stored: true };
  } catch (e) {
    if (tooBig) return { rb: tooBig, fresh: true, stored: false };
    // The scan itself failed: that is the answer. Otherwise the cache layer did (or is absent, outside Next):
    // run the scan without it, reusing the one already in flight.
    if (computed && (await computed.then(() => false, () => true))) throw e;
    return { rb: await run(), fresh: true, stored: false };
  }
}

class RateLimited extends Error {}

function errorEvent(e: unknown, apiKey: string): Extract<ScanEvent, { error: string }> {
  if (e instanceof RateLimited) return { error: RATE_LIMIT_MESSAGE, status: 429, rateLimited: true };
  // Coverage messages are Niyam's own sentences, but one can quote a provider message: never let the key through.
  if (e instanceof CoverageError) return { error: e.message.split(apiKey).join('…'), status: 422, gaps: e.gaps, coverageError: true, ...(e.tooLarge ? { tooLarge: true } : {}) };
  // Anything else stays in the server log only: a raw fetch or provider message can carry the request URL, key included.
  console.error('[scan]', e);
  return { error: 'Scan failed: the history provider could not be read. Try again, or open one of the examples.', status: 502 };
}

async function scan(address: string, network: NetworkKey, apiKey: string, ip: string, emit: (e: ScanEvent) => void): Promise<Extract<ScanEvent, { result: unknown }>> {
  const rpc = { callsPerSecond: CALLS_PER_SECOND };
  emit({ phase: 'fingerprint' });
  const { fingerprint, tip } = await historyFingerprint(address, network, { apiKey, rpc });
  const key = `${NETWORKS[network].chainId}:${address.toLowerCase()}:${fingerprint}`;
  const info = (rb: Rulebook, hit: boolean, stored?: boolean): CacheInfo => ({ hit, coveredBlock: rb.tipBlock, checkedBlock: Math.max(tip, rb.tipBlock), ...(stored === undefined ? {} : { stored }) });

  const mem = memory.get(key);
  if (mem) { emit({ phase: 'cached' }); return { result: { ...mem, cache: info(mem, true) } }; }
  // past the memory cache: this is a live scan, and it counts against the caller's allowance
  if (!takeLiveScan(ip)) throw new RateLimited();

  let p = inflight.get(key);
  if (!p) {
    p = throughDataCache(['niyam-scan-v2', key], async () => {
      const h = await readHistory(address, network, { apiKey, rpc, maxEstimatedCalls: MAX_ESTIMATED_CALLS, onProgress: (phase) => emit({ phase }) });
      emit({ phase: 'rules' });
      // Deterministic: computed evidence, fixed thresholds, look-alike detection. No model; rationales are template text.
      return authorRulebook(h, { now: Math.floor(Date.now() / 1000) });
    }).finally(() => inflight.delete(key));
    inflight.set(key, p);
  }
  const { rb, fresh, stored } = await p;
  if (!fresh) emit({ phase: 'cached' });
  if (memory.size >= MEMORY_MAX) memory.delete(memory.keys().next().value!);
  memory.set(key, rb);
  return { result: { ...rb, cache: info(rb, !fresh, stored) } };
}

const TIMEOUT: Extract<ScanEvent, { error: string }> = { error: 'The live scan took too long and was stopped. Large histories can exceed the time this server allows.', status: 504, timeout: true };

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

  const ip = clientIp(req);
  const run = (emit: (e: ScanEvent) => void) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    return Promise.race([
      scan(address, network, apiKey, ip, emit).catch((e) => errorEvent(e, apiKey)),
      new Promise<typeof TIMEOUT>((r) => { timer = setTimeout(() => r(TIMEOUT), ANSWER_BY_MS); }),
    ]).finally(() => clearTimeout(timer));
  };

  if (!(req.headers.get('accept') ?? '').includes('application/x-ndjson')) {
    const out = await run(() => {});
    if ('result' in out) return NextResponse.json(out.result);
    const { status, ...rest } = out;
    return NextResponse.json(rest, { status });
  }

  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      let open = true;
      const send = (e: ScanEvent | { tick: number }) => { if (open) controller.enqueue(enc.encode(`${JSON.stringify(e)}\n`)); };
      // A phase can run for minutes without a byte (the calls of a large history): a line every 10 s keeps the
      // connection visibly alive through proxies. Clients ignore lines that are not a phase, result or error.
      let n = 0;
      const beat = setInterval(() => send({ tick: ++n }), 10_000);
      try { send(await run(send)); } finally { clearInterval(beat); open = false; controller.close(); }
    },
  });
  return new Response(stream, { headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no' } });
}
