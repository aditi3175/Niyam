/**
 * Live scans per client IP, in this instance's memory (each serverless instance keeps its own count). A sliding
 * window: at most LIVE_SCANS_PER_WINDOW scans in any WINDOW_MS. Only live scans are charged: the route asks
 * after its memory cache missed.
 */
export const LIVE_SCANS_PER_WINDOW = 8;
export const WINDOW_MS = 10 * 60_000;
const MAX_TRACKED = 5_000;
export const RATE_LIMIT_MESSAGE = 'Too many live scans from this address. Try again in a few minutes, or open one of the pre-scanned examples.';

const g = globalThis as unknown as { __niyamScanHits?: Map<string, number[]> };
const hits = (g.__niyamScanHits ??= new Map<string, number[]>());

/** The client's address: the first x-forwarded-for entry (the platform sets it), else x-real-ip. */
export function clientIp(req: Request): string {
  const first = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return first || req.headers.get('x-real-ip')?.trim() || 'unknown';
}

/** Charge one live scan to `ip`. False, and nothing charged, when it already used the window's allowance. */
export function takeLiveScan(ip: string, now = Date.now()): boolean {
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= LIVE_SCANS_PER_WINDOW) { hits.set(ip, recent); return false; }
  recent.push(now);
  hits.delete(ip); // re-insert: the map's order stays oldest-touched first
  hits.set(ip, recent);
  if (hits.size > MAX_TRACKED) hits.delete(hits.keys().next().value!);
  return true;
}
