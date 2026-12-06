'use client';

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import Link from 'next/link';
import type { Rulebook } from '@niyam/author';
import { RulebookView } from './rulebook-view';
import { ReviewScreen, type ReviewChoice } from './review-screen';
import dynamic from 'next/dynamic';
// The wallet, mint and signing code (viem, the Bloxchain SDK) loads only once the review is confirmed on /provision:
// it renders after a choice exists, in the browser only, so no other page downloads it.
const ProvisionFlow = dynamic(() => import('./provision-flow').then((m) => m.ProvisionFlow), { ssr: false, loading: () => <p className="muted small">Loading the wallet steps…</p> });
import { ProvStep, ProvChart, statesOf } from './prov-step';
import { appsLine } from './counts';
import { kept } from './format';
import { ResultSummary, plantedOf } from './result-summary';
import examplesJson from './examples.json';

const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;
/** /api/scan's maxDuration (300 s): the server answers its own timeout at 280 s, so that normally comes first. */
/** What each streamed step of a live scan is doing, in plain words. */
export const PHASE_TEXT: Record<string, string> = {
  fingerprint: 'Checking for new activity…', transfers: 'Reading payments…', missing: 'Finding missed transactions…',
  counterparties: 'Checking who you paid…', calls: 'Checking apps you used…', approvals: 'Checking token approvals…',
  rules: 'Writing your rules…', cached: 'No new activity: using the saved scan…',
};
export const SCAN_TIMEOUT_MS = 300_000;
export const TIMEOUT_MESSAGE = 'The live scan took too long and was stopped. Large histories can exceed the time this server allows.';
export const EXAMPLES_HINT = 'Try one of the pre-scanned examples above: they load instantly, with no live call.';

type Net = { key: string; name: string; explorer: string };
type ScanResult = Rulebook & { cache?: { hit: boolean; coveredBlock: number; checkedBlock: number } };
export type ScanError = { error: string; gaps?: { source: string; fromBlock: number; toBlock: number; reason: string }[]; coverageError?: boolean; rateLimited?: boolean; hint?: boolean };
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
    return { ok: false, error: { error: 'The scan service returned an error. Try again, or open a pre-scanned example.', hint: true } };
  } catch {
    if (timedOut) return { ok: false, error: { error: TIMEOUT_MESSAGE, hint: true } };
    return { ok: false, error: { error: 'Could not reach the scan service. Check your connection, then try again.', hint: true } };
  } finally {
    clearTimeout(timer);
  }
}

/** The scan API's 400 for a malformed address (api/scan/route.ts), also shown before any request when the input is not one. */
export const ADDRESS_MESSAGE = 'Enter a 0x-prefixed, 40-hex-character address.';

/** One calm heading per kind of failure; the plain message from the scan follows it. */
function errorTitle(e: ScanError): string {
  if (e.coverageError) return 'Coverage error — no partial rulebook is shown.';
  if (e.error === TIMEOUT_MESSAGE) return 'The scan took too long.';
  if (e.rateLimited) return 'Live scans are paused for a few minutes.';
  if (!e.hint) return e.error === ADDRESS_MESSAGE ? 'That isn’t an address.' : 'That address can’t be scanned.';
  return 'The scan didn’t finish.';
}

export function ScanErrorBox({ error, onRetry }: { error: ScanError; onRetry?: () => void }) {
  return (
    <div id="scan-error" role="alert" className="error-box scan-error">
      <p className="err-title"><strong>{errorTitle(error)}</strong></p>
      <p>{error.error}</p>
      {error.gaps?.length ? <ul>{error.gaps.map((g, i) => <li key={i}>{g.source}: blocks {g.fromBlock.toLocaleString('en-US')}–{g.toBlock.toLocaleString('en-US')} — {g.reason}</li>)}</ul> : null}
      {error.hint && !error.rateLimited ? <p>{EXAMPLES_HINT}</p> : null}
      {onRetry && error.hint && !error.rateLimited ? <button type="button" className="primary" onClick={onRetry}>Try again</button> : null}
    </div>
  );
}

/** What the owner would sign, as one string: equal strings, equal batches. */
const fingerprint = (c: ReviewChoice) => JSON.stringify([c.vault?.approved ?? null, c.vault?.batches.length ?? 0, c.spend?.approved ?? null, c.spend?.batches.length ?? 0]);

/** True once per document: it was loaded by a reload of the URL now in the address bar. */
let reloadSeen = false;
function reloadedHere(): boolean {
  if (reloadSeen) return false;
  reloadSeen = true;
  const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
  return nav?.type === 'reload' && new URL(nav.name).href === window.location.href;
}

/**
 * The scan, the rulebook and the review. With `provision`, the provisioning flow follows the review (/provision);
 * otherwise the review ends with a link there carrying the same address or example.
 */
export function ScanForm({ networks, provision = false, initialAddress = '', initialExample, hero, afterHero }: {
  networks: Net[]; provision?: boolean; initialAddress?: string; initialExample?: string;
  /** Home only: the form sits in the hero's right column, under this copy, beside the नियम wordmark. */
  hero?: ReactNode;
  /** Home only: the picture under the wordmark. */
  /** Home only: rendered between the hero and the result (the proven cards). */
  afterHero?: ReactNode;
}) {
  const first = initialExample ? EXAMPLES.find((x) => x.id === initialExample) ?? null : null;
  const [address, setAddress] = useState(ADDRESS_RE.test(initialAddress) ? initialAddress : '');
  const [network, setNetwork] = useState(networks[0]?.key ?? 'base');
  const [busy, setBusy] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [phase, setPhase] = useState('');
  const [result, setResult] = useState<ScanResult | null>(first?.rulebook ?? null);
  const [example, setExample] = useState<Example | null>(first);
  const [error, setError] = useState<ScanError | null>(null);
  const [choice, setChoice] = useState<ReviewChoice | null>(null);
  // /provision: Review is done only when the owner says so; mint and approve report what actually happened
  // "Looks right" is remembered (this tab) for exactly the choices it confirmed: a reload keeps it, any change undoes it
  const reviewKey = result ? `prov-reviewed:${result.network}:${result.subject}:${result.tipBlock}` : null;
  const [reviewedFor, setReviewedFor] = useState<string | null>(null);
  const [progress, setProgress] = useState({ minted: false, approved: false });
  useEffect(() => { setReviewedFor(reviewKey ? kept.get<string>(reviewKey) ?? null : null); setProgress({ minted: false, approved: false }); }, [reviewKey]);
  const reviewed = !!choice && reviewedFor !== null && reviewedFor === fingerprint(choice);
  const confirmReview = () => {
    if (!choice || !reviewKey) return;
    const f = fingerprint(choice);
    setReviewedFor(f);
    kept.set(reviewKey, f);
  };
  const inflight = useRef<AbortController | null>(null);
  const resultRef = useRef<HTMLDivElement | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);
  const shown = result ? `${result.subject}:${result.tipBlock}` : error ? 'error' : '';

  // On the home page the result renders right under the hero: bring it into view when one arrives.
  useEffect(() => {
    if (!hero || !shown) return;
    const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    resultRef.current?.scrollIntoView?.({ behavior: still ? 'auto' : 'smooth', block: 'start' });
  }, [hero, shown]);

  useEffect(() => {
    if (!busy) return;
    const t0 = Date.now();
    setElapsed(0);
    const id = setInterval(() => setElapsed(Math.floor((Date.now() - t0) / 1000)), 1000);
    return () => clearInterval(id);
  }, [busy]);

  /** What is on screen goes in the address bar (replacing, not adding history), so a reload or a shared link shows it again. */
  function keepInUrl(q: Record<string, string>) {
    window.history.replaceState(window.history.state, '', `${window.location.pathname}?${new URLSearchParams(q)}`);
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    await scan(address);
  }

  /** One live scan at a time: a second request while one runs is dropped. */
  async function scan(raw: string, on: string = network) {
    if (inflight.current) return;
    const a = raw.trim();
    if (!ADDRESS_RE.test(a)) { setError({ error: ADDRESS_MESSAGE }); setResult(null); setExample(null); return; }
    const ctl = new AbortController();
    inflight.current = ctl;
    setBusy(true); setError(null); setResult(null); setExample(null);
    keepInUrl({ address: a, network: on });
    setPhase('');
    const out = await runScan(a, on, { signal: ctl.signal, onPhase: setPhase });
    if (inflight.current !== ctl) return; // dropped: an example was opened meanwhile
    inflight.current = null;
    setBusy(false);
    if (out.ok) setResult(out.result); else setError(out.error);
  }

  // Back to what the address bar says after a reload or from a shared link: ?example= opens it, ?address= scans it again.
  // Read in the browser, so both pages stay statically served (/provision's server already passes ?example= in).
  useEffect(() => {
    // Landing page only: a reload starts over (no result, top of the page). Only when this document was reloaded at
    // this very URL, so a link into /?example= from another page still opens the result.
    if (!provision && reloadedHere()) {
      window.history.replaceState(window.history.state, '', window.location.pathname);
      window.history.scrollRestoration = 'manual';
      window.scrollTo(0, 0);
      if (document.readyState !== 'complete') window.addEventListener('load', () => window.scrollTo(0, 0), { once: true });
      return;
    }
    if (first) return;
    const q = new URLSearchParams(window.location.search);
    const x = EXAMPLES.find((e) => e.id === q.get('example'));
    if (x) return showExample(x);
    const a = q.get('address') ?? initialAddress;
    const on = networks.some((n) => n.key === q.get('network')) ? q.get('network')! : network;
    if (ADDRESS_RE.test(a)) { setAddress(a); setNetwork(on); void scan(a, on); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function showExample(x: Example) {
    inflight.current?.abort();
    inflight.current = null;
    setBusy(false); setError(null);
    setExample(x); setResult(x.rulebook);
    // /provision reads ?example= on load: keep it in the address bar so a reload or a shared link shows the same rulebook
    keepInUrl({ example: x.id });
  }

  const net = networks.find((n) => n.key === (result?.network ?? network)) ?? networks[0]!;
  const scanNet = networks.find((n) => n.key === network)?.name ?? 'Base';

  const chips = (
    <div className="chips">
      {EXAMPLES.map((x) => (
        <button key={x.id} type="button" className="example" data-example={x.id} onClick={() => showExample(x)} aria-pressed={example?.id === x.id} data-tip={x.blurb}>
          <strong>{x.label}</strong> <code>{short(x.rulebook.subject)}</code>
        </button>
      ))}
    </div>
  );

  const controls = (
    <>
      <form ref={formRef} onSubmit={onSubmit} className="scan">
        <label htmlFor="address" className="sr-only">Address</label>
        <input id="address" name="address" placeholder="0x… paste an address" value={address} onChange={(e) => setAddress(e.target.value)}
          autoComplete="off" spellCheck={false} aria-invalid={error && !result ? true : undefined} aria-describedby={error ? 'scan-error' : undefined} />
        <label htmlFor="network" className="sr-only">Network</label>
        <select id="network" value={network} onChange={(e) => setNetwork(e.target.value)} disabled={busy}>
          {networks.map((n) => <option key={n.key} value={n.key}>{n.name}</option>)}
        </select>
        {/* one primary action per screen: once a result shows, its next step is primary and Scan steps back */}
        <button type="submit" className={hero && result ? 'is-secondary' : undefined} disabled={busy} aria-disabled={busy}>{busy ? 'Reading…' : hero ? 'Scan' : 'Read the rulebook'}</button>
      </form>
      {hero ? <p className="readonly" data-readonly="">Read-only · no wallet · no signing</p> : null}

      <div className="examples" aria-label="Pre-scanned examples">
        <p className="muted small">{provision ? 'Or open a pre-scanned example:' : 'No address handy? Try a pre-scanned one, it loads instantly:'}</p>
        {chips}
      </div>
    </>
  );

  const fullRulebook = result ? (
    <details className="more" data-more="rulebook" open={!!result.blocked.length}>
      <summary><strong>Full rulebook</strong><span>payees, contracts, other look-alikes, risks, coverage</span></summary>
      <RulebookView rb={result} explorer={net.explorer} cache={result.cache} shownAbove={plantedOf(result)} />
    </details>
  ) : null;

  /** /provision: back to the start card (the address bar goes back to /provision too). */
  function clearScan() {
    inflight.current?.abort();
    inflight.current = null;
    setBusy(false); setResult(null); setExample(null); setError(null); setChoice(null);
    window.history.replaceState(window.history.state, '', window.location.pathname);
  }

  const status = (
    <>
      {busy && <p className="muted" aria-live="polite" data-progress>{PHASE_TEXT[phase] ?? `Reading full history from ${scanNet}…`} {elapsed}s · large histories can take a few minutes.</p>}
      {error && <ScanErrorBox error={error} onRetry={() => (formRef.current ? formRef.current.requestSubmit() : void scan(result?.subject ?? address))} />}
    </>
  );

  if (provision) {
    const states = statesOf([reviewed, progress.minted, progress.approved]);
    const planted = result ? result.hazards.filter((z) => z.verdict === 'planted').length : 0;
    const payees = result ? result.payees.filter((p) => p.included).length : 0;
    const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
    return (
      <section className="prov-flow">
        {!result ? (
          <>
            <div className="start-card" data-prov-entry="empty">
              <h2>Start from a scan</h2>
              <p className="muted small">Paste the address whose history should become the rules. Read-only · no wallet · no signing.</p>
              {controls}
              {status}
            </div>
            <div className="pflow-muted" aria-label="What follows a scan"><ProvChart states={['later', 'later', 'later']} /></div>
          </>
        ) : (
          <>
            <div className="prov-strip" data-prov-entry="loaded">
              <p>
                Rulebook for <code title={result.subject}>{short(result.subject)}</code>
                {' · '}{plural(payees, 'payee')}{' · '}{appsLine(result)}{' · '}{plural(planted, 'look-alike')} refused
              </p>
              <p className="prov-strip-links">
                <Link href={example ? `/?example=${example.id}` : `/?address=${result.subject}&network=${result.network}`}>See the full result →</Link>
                <button type="button" className="linkish" onClick={clearScan}>change address</button>
              </p>
            </div>
            {example && <p className="notice small" data-example-stamp>Example, not a live scan: {exampleStamp(example)}.</p>}
            {result.blocked.length ? <p className="error-box" role="alert"><strong>History incomplete:</strong> no rules can be written from it. <Link href={example ? `/?example=${example.id}` : `/?address=${result.subject}&network=${result.network}`}>See the full result</Link>.</p> : null}
            <ProvChart states={states} />
            <ol className="pstepper">
              <ProvStep n={1} title="Review" state={states[0]!} line={reviewed ? 'You checked both accounts and what the owner signs' : 'Check both accounts, then confirm'}>
                <ReviewScreen key={`${result.subject}:${result.tipBlock}`} rb={result} explorer={net.explorer} onChange={setChoice} remember={`${result.network}:${result.subject}:${result.tipBlock}`} layout="provision" />
                <div className="review-ok">
                  <button type="button" className="primary" onClick={confirmReview} disabled={reviewed || !choice?.offerable}>{reviewed ? 'Reviewed' : 'Looks right'}</button>
                  {!choice?.offerable ? <p className="why">Nothing to sign yet: the review must offer batches for both accounts.</p>
                    : reviewed ? <p className="why">Changing a tick asks you to review again.</p> : null}
                </div>
              </ProvStep>
              {choice ? <ProvisionFlow key={result.subject} choice={choice} network="base-sepolia" remember={result.subject} layout="stepper"
                states={[states[1]!, states[2]!]} onProgress={setProgress} /> : null}
            </ol>
          </>
        )}
      </section>
    );
  }

  return (
    <section>
      {hero ? (
        <header className="hero">
          {hero}
          {controls}
        </header>
      ) : controls}

      <div ref={resultRef} className="result-anchor">
        {status}
        {example && <p className="notice small" data-example-stamp>Example, not a live scan: {exampleStamp(example)}.</p>}
        {result ? (
          // the answer first; the detail folded, for anyone who wants to check it
          <>
            <ResultSummary rb={result} explorer={net.explorer} />
            {fullRulebook}
            <details className="more" data-more="review">
              <summary><strong>What the owner would sign</strong><span>every batch, decoded line by line</span></summary>
              <ReviewScreen key={`${result.subject}:${result.tipBlock}`} rb={result} explorer={net.explorer} onChange={setChoice} remember={`${result.network}:${result.subject}:${result.tipBlock}`} />
            </details>
          </>
        ) : null}
        {result ? (
          <div className="next-step">
            <p>Want these rules on your own accounts?</p>
            <Link className="btn primary" href={example ? `/provision?example=${example.id}` : `/provision?address=${result.subject}&network=${result.network}`}>Put these rules on your own accounts →</Link>
          </div>
        ) : null}
      </div>
      {/* the result page stays focused: the home sections return when the result is cleared */}
      {result || busy ? null : afterHero}
    </section>
  );
}
