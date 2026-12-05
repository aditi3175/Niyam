'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { RulebookView } from './rulebook-view';
import { ResultSummary, plantedOf } from './result-summary';
import { ScanErrorBox, ExampleChips } from './scan-form';
import { runScan, exampleFor, exampleStamp, scanPath, setupPath, type Net, type ScanError, type ScanResult } from './scan-data';
import { kept, short } from './format';

/** The streamed steps of a live scan, in order, in plain words. */
export const STEPS: [string, string][] = [
  ['transfers', 'Reading payments'], ['missing', 'Finding missed transactions'], ['counterparties', 'Checking who you paid'],
  ['calls', 'Checking apps you used'], ['approvals', 'Checking token approvals'], ['rules', 'Writing your rules'],
];

/** Where a finished scan is kept for this tab, so the setup page and a reload need no second scan. */
export const keptScan = (network: string, address: string) => `scan:${network}:${address.toLowerCase()}`;

/** A live scan: runs once per address, reports each real step, keeps the result for the tab. */
export function useScan(net: Net, address: string, skip: boolean) {
  const [result, setResult] = useState<ScanResult | null>(null);
  const [error, setError] = useState<ScanError | null>(null);
  const [phases, setPhases] = useState<string[]>([]);
  const [busy, setBusy] = useState(!skip);
  const [elapsed, setElapsed] = useState(0);
  const ctl = useRef<AbortController | null>(null);

  async function run() {
    ctl.current?.abort();
    const c = new AbortController();
    ctl.current = c;
    setBusy(true); setError(null); setResult(null); setPhases([]);
    const out = await runScan(address, net.key, { signal: c.signal, onPhase: (p) => setPhases((x) => [...x, p]) });
    if (c.signal.aborted) return;
    setBusy(false);
    if (out.ok) { setResult(out.result); kept.set(keptScan(net.key, address), out.result); } else setError(out.error);
  }

  useEffect(() => {
    if (skip) return;
    void run();
    return () => ctl.current?.abort();
  }, [net.key, address, skip]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!busy) return;
    const t0 = Date.now();
    setElapsed(0);
    const id = setInterval(() => setElapsed(Math.floor((Date.now() - t0) / 1000)), 1000);
    return () => clearInterval(id);
  }, [busy]);

  return { result, error, phases, busy, elapsed, retry: run };
}

/** The steps, each ticked as the server reports it done. */
export function ScanProgress({ phases, elapsed }: { phases: string[]; elapsed: number }) {
  const cached = phases.includes('cached');
  const at = STEPS.findIndex(([id]) => id === phases.at(-1));
  return (
    <div className="progress" aria-live="polite" data-progress="">
      {cached ? <p>No new activity since the last scan: using it.</p> : (
        <ol>
          {STEPS.map(([id, label], i) => {
            const state = at < 0 ? (i === 0 && phases.length ? 'now' : 'later') : i < at ? 'done' : i === at ? 'now' : 'later';
            return <li key={id} className={state}><i aria-hidden>{state === 'done' ? '✓' : ''}</i>{label}{state === 'now' ? '…' : ''}</li>;
          })}
        </ol>
      )}
      <p className="small">{elapsed} s · a long history can take a few minutes</p>
    </div>
  );
}

/** /scan/[network]/[address]: the answer, then the setup link, then the full rulebook folded. */
export function ScanView({ net, address, live }: { net: Net; address: string; live: boolean }) {
  const example = live ? null : exampleFor(net.key, address);
  const s = useScan(net, address, !!example);
  const result = example?.rulebook ?? s.result;
  const [copied, setCopied] = useState(false);

  return (
    <main className="wide scan-page">
      <p className="back"><Link href="/">← New scan</Link></p>
      <header className="page-hero">
        <h1>What Niyam found</h1>
        <p className="sub"><code title={address}>{short(address)}</code> on {net.name}{result ? <> · full history to block {result.tipBlock.toLocaleString('en-US')}</> : null}</p>
        {example ? (
          <p className="example-badge" data-example-stamp="">
            <strong>Example</strong> <span>{exampleStamp(example)}</span> <Link className="btn" href={scanPath(net.key, address, true)}>Scan it live</Link>
          </p>
        ) : null}
      </header>

      {s.busy ? <ScanProgress phases={s.phases} elapsed={s.elapsed} /> : null}
      {s.error ? <><ScanErrorBox error={s.error} onRetry={() => void s.retry()} /><ExampleChips /></> : null}

      {result ? (
        <>
          <ResultSummary rb={result} explorer={net.explorer} />
          <div className="next-step">
            <Link className="btn primary" href={setupPath(net.key, address, live)}>Set up these rules →</Link>
            <button type="button" className="btn" onClick={() => { void navigator.clipboard?.writeText(window.location.href).then(() => setCopied(true)); }}>{copied ? 'Link copied' : 'Copy link'}</button>
          </div>
          <details className="more" data-more="rulebook" open={!!result.blocked.length}>
            <summary><strong>Full rulebook</strong><span>payees, apps, other look-alikes, risks, what was read</span></summary>
            <RulebookView rb={result} explorer={net.explorer} cache={(result as ScanResult).cache} shownAbove={plantedOf(result)} />
          </details>
        </>
      ) : null}
    </main>
  );
}
