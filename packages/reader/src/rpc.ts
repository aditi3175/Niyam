/**
 * Minimal JSON-RPC client for Alchemy with retry and exponential backoff.
 *
 * Retries: HTTP 429 and 5xx, network errors, and JSON-RPC errors that signal throttling
 * (code 429 / -32005, or a "rate"/"capacity"/"exceeded" message). Honours Retry-After.
 * Other JSON-RPC errors are returned to the caller as RpcError, so callers can decide
 * (e.g. split a getLogs range that is too large).
 */
export type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) => Promise<{
  ok: boolean;
  status: number;
  headers: { get(name: string): string | null };
  json(): Promise<any>;
}>;

export class RpcError extends Error {
  constructor(message: string, readonly code?: number) {
    super(message);
    this.name = 'RpcError';
  }
}

export interface RpcOptions {
  url: string;
  fetch?: FetchLike;
  maxRetries?: number;
  baseDelayMs?: number;
  /** Max JSON-RPC calls per HTTP batch. */
  batchSize?: number;
  sleep?: (ms: number) => Promise<void>;
  /**
   * Client-side pacing, in JSON-RPC calls per second (a batch of n counts as n). Alchemy's free tier limits
   * compute units per second; ~20 calls/s of the methods used here stays under it. 0 disables pacing.
   */
  callsPerSecond?: number;
}

const THROTTLE_RE = /rate|capacity|exceeded|too many|throughput/i;

export class Rpc {
  private readonly fetch: FetchLike;
  private readonly maxRetries: number;
  private readonly baseDelayMs: number;
  readonly batchSize: number;
  private readonly sleep: (ms: number) => Promise<void>;
  private id = 0;
  private readonly cps: number;
  private nextFree = 0;
  /** Count of HTTP requests sent; reported so a scan's quota cost is visible. */
  requests = 0;

  constructor(private readonly opts: RpcOptions) {
    this.fetch = opts.fetch ?? (globalThis.fetch as unknown as FetchLike);
    this.maxRetries = opts.maxRetries ?? 6;
    this.baseDelayMs = opts.baseDelayMs ?? 400;
    this.batchSize = opts.batchSize ?? 20;
    this.cps = opts.callsPerSecond ?? 20;
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  }

  /** Reserve `n` calls' worth of the per-second budget, waiting if it is spent. */
  private async pace(n: number) {
    if (!this.cps) return;
    const now = Date.now();
    const start = Math.max(now, this.nextFree);
    this.nextFree = start + (n * 1000) / this.cps;
    if (start > now) await this.sleep(start - now);
  }

  private async post(body: unknown): Promise<any> {
    let attempt = 0;
    await this.pace(Array.isArray(body) ? body.length : 1);
    for (;;) {
      let retryAfterMs: number | undefined;
      try {
        this.requests++;
        const res = await this.fetch(this.opts.url, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(30_000),
        });
        if (res.status === 429 || res.status >= 500) {
          const ra = Number(res.headers.get('retry-after'));
          if (Number.isFinite(ra) && ra > 0) retryAfterMs = ra * 1000;
          throw new RetryableError(`HTTP ${res.status}`);
        }
        let json: any;
        try { json = await res.json(); } catch { json = undefined; }
        if (!res.ok) {
          // Providers put the reason in the JSON body of a 4xx (e.g. a getLogs range limit); surface it.
          const err = (Array.isArray(json) ? json[0] : json)?.error;
          if (err && !Array.isArray(json)) return json;
          throw new RpcError(err?.message ? String(err.message) : `HTTP ${res.status}`, err?.code);
        }
        // A throttled single call comes back as an error object; a throttled batch can too.
        const errs = (Array.isArray(json) ? json : [json]).map((r: any) => r?.error).filter(Boolean);
        if (errs.some((e: any) => e.code === 429 || e.code === -32005 || THROTTLE_RE.test(String(e.message)))) {
          throw new RetryableError(`throttled: ${errs[0]?.message}`);
        }
        return json;
      } catch (e) {
        const retryable = e instanceof RetryableError || (e instanceof Error && (e.name === 'TimeoutError' || e.name === 'TypeError'));
        if (!retryable || attempt >= this.maxRetries) {
          if (e instanceof RetryableError) throw new RpcError(`gave up after ${attempt + 1} attempts: ${e.message}`);
          throw e;
        }
        const backoff = Math.max(1000, this.baseDelayMs * 2 ** attempt) + Math.floor(Math.random() * this.baseDelayMs);
        const wait = retryAfterMs ?? backoff;
        // A throttle applies to the whole key, not this request: hold back every request still to start.
        if (this.cps) this.nextFree = Math.max(this.nextFree, Date.now() + wait);
        await this.sleep(wait);
        attempt++;
      }
    }
  }

  async call<T = any>(method: string, params: unknown[] = []): Promise<T> {
    const json = await this.post({ jsonrpc: '2.0', id: ++this.id, method, params });
    if (json.error) throw new RpcError(String(json.error.message ?? 'RPC error'), json.error.code);
    return json.result as T;
  }

  /**
   * Many calls in JSON-RPC batches. Returns results in input order; an individual error becomes an RpcError
   * in that slot rather than failing the whole batch. Chunks go out concurrently: the per-second pacing still
   * spaces them, but one chunk's network time no longer waits for the previous chunk's.
   */
  async batch<T = any>(calls: { method: string; params: unknown[] }[]): Promise<(T | RpcError)[]> {
    const out: (T | RpcError)[] = new Array(calls.length);
    const chunks: Promise<void>[] = [];
    for (let i = 0; i < calls.length; i += this.batchSize) {
      const chunk = calls.slice(i, i + this.batchSize);
      const base = this.id + 1;
      this.id += chunk.length;
      chunks.push(this.post(chunk.map((c, k) => ({ jsonrpc: '2.0', id: base + k, method: c.method, params: c.params }))).then((json) => {
        const byId = new Map<number, any>((Array.isArray(json) ? json : [json]).map((r: any) => [r.id, r]));
        chunk.forEach((_, k) => {
          const r = byId.get(base + k);
          out[i + k] = !r ? new RpcError('missing response in batch') : r.error ? new RpcError(String(r.error.message), r.error.code) : (r.result as T);
        });
      }));
    }
    await Promise.all(chunks);
    return out;
  }
}

class RetryableError extends Error {}
