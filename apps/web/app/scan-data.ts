/**
 * The scan's data side, usable on the server and in the browser: the examples, the scan call, and where a scan lives.
 */
import type { Rulebook } from '@niyam/author';
import examplesJson from './examples.json';

export const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;
/** What each streamed step of a live scan is doing, in plain words. */
export const PHASE_TEXT: Record<string, string> = {
  fingerprint: 'Checking for new activity…', transfers: 'Reading payments…', missing: 'Finding missed transactions…',
  counterparties: 'Checking who you paid…', calls: 'Checking apps you used…', approvals: 'Checking token approvals…',
  rules: 'Writing your rules…', cached: 'No new activity: using the saved scan…',
};
/** The server answers within 285 s (maxDuration 300); the page waits a little longer than that. */
export const SCAN_TIMEOUT_MS = 300_000;
export const TIMEOUT_MESSAGE = 'The live scan took too long and was stopped. Large histories can exceed the time this server allows.';
export const EXAMPLES_HINT = 'Try one of the pre-scanned examples: they load instantly, with no live call.';

export type Net = { key: string; name: string; explorer: string };
export type ScanResult = Rulebook & { cache?: { hit: boolean; coveredBlock: number; checkedBlock: number } };
export type ScanError = { error: string; gaps?: { source: string; fromBlock: number; toBlock: number; reason: string }[]; coverageError?: boolean; hint?: boolean };
export type Example = { id: string; label: string; blurb: string; recordedAt: string; tipBlock: number; rulebook: Rulebook };
export type ScanOutcome = { ok: true; result: ScanResult } | { ok: false; error: ScanError };

/** Pre-scanned results, committed (scripts/build-examples.ts). Loading one makes no request. */
export const EXAMPLES = examplesJson as unknown as Example[];

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
export const exampleStamp = (x: Example) => `pre-scanned on ${x.recordedAt.slice(0, 10)}, Base block ${x.tipBlock.toLocaleString('en-US')}`;

/**
 * One live scan. Never throws, never returns raw output: every failure (timeout, HTML error page, network) becomes
 * a plain message. `signal` lets the page drop a scan it no longer wants.
 */
export async function runScan(address: string, network: string, opts: { fetch?: typeof fetch; timeoutMs?: number; signal?: AbortSignal; onPhase?: (phase: string) => void } = {}): Promise<ScanOutcome> {
  const doFetch = opts.fetch ?? fetch;
  const ctl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; ctl.abort(); }, opts.timeoutMs ?? SCAN_TIMEOUT_MS);
  opts.signal?.addEventListener('abort', () => ctl.abort(), { once: true });
  try {
    const res = await doFetch('/api/scan', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/x-ndjson, application/json' }, body: JSON.stringify({ address, network }), signal: ctl.signal });
    let json: unknown, status = res.status;
    if (/ndjson/.test(res.headers.get('content-type') ?? '') && res.body) {
      // One JSON object per line: phases as the scan runs, then the result or the error.
      const reader = res.body.getReader(), dec = new TextDecoder();
      let buf = '';
      for (;;) {
        const { done, value } = await reader.read();
        buf += dec.decode(value, { stream: !done });
        let nl: number;
        while ((nl = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1);
          if (!line) continue;
          const ev = JSON.parse(line) as { phase?: string; result?: unknown; error?: string; status?: number };
          if (ev.phase) opts.onPhase?.(ev.phase);
          else if (ev.result) json = ev.result;
          else if (typeof ev.error === 'string') { const { status: st, ...rest } = ev; json = rest; status = st ?? 502; }
        }
        if (done) break;
      }
    } else {
      try { json = JSON.parse(await res.text()); } catch { json = undefined; }
    }
    if (status < 400 && json && typeof json === 'object' && 'subject' in json) return { ok: true, result: json as ScanResult };
    if (json && typeof json === 'object' && typeof (json as ScanError).error === 'string') {
      const e = json as ScanError;
      return { ok: false, error: { ...e, hint: status !== 400 } };
    }
    // Not our JSON: the platform answered instead (e.g. a 504 HTML page when the function hits its time limit).
    if (status === 504 || status === 408) return { ok: false, error: { error: TIMEOUT_MESSAGE, hint: true } };
    return { ok: false, error: { error: `The scan service returned an unexpected response (HTTP ${status}).`, hint: true } };
  } catch {
    if (timedOut) return { ok: false, error: { error: TIMEOUT_MESSAGE, hint: true } };
    return { ok: false, error: { error: 'Could not reach the scan service.', hint: true } };
  } finally {
    clearTimeout(timer);
  }
}

/** Where a scan lives: /scan/<network>/<address>. `live` asks for a live scan of an address that is also an example. */
export const scanPath = (network: string, address: string, live = false) => `/scan/${network}/${address}${live ? '?live=1' : ''}`;
export const setupPath = (network: string, address: string, live = false) => `/scan/${network}/${address}/setup${live ? '?live=1' : ''}`;
/** The pre-scanned example for this address, if it is one (examples are Base addresses). */
export const exampleFor = (network: string, address: string) =>
  network === 'base' ? EXAMPLES.find((x) => x.rulebook.subject.toLowerCase() === address.toLowerCase()) ?? null : null;

