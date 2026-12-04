'use client';

import { useState, type FormEvent } from 'react';
import type { Rulebook } from '@niyam/author';
import { RulebookView } from './rulebook-view';
import { ReviewScreen, type ReviewChoice } from './review-screen';
import { ProvisionFlow } from './provision-flow';

const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;

type Net = { key: string; name: string; explorer: string };
type ScanResult = Rulebook & { cache?: { hit: boolean; coveredBlock: number; checkedBlock: number } };
type ScanError = { error: string; gaps?: { source: string; fromBlock: number; toBlock: number; reason: string }[]; coverageError?: boolean };

export function ScanForm({ networks }: { networks: Net[] }) {
  const [address, setAddress] = useState('');
  const [network, setNetwork] = useState(networks[0]?.key ?? 'base');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [error, setError] = useState<ScanError | null>(null);
  const [choice, setChoice] = useState<ReviewChoice | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const a = address.trim();
    if (!ADDRESS_RE.test(a)) { setError({ error: 'Enter a 0x-prefixed, 40-hex-character address.' }); setResult(null); return; }
    setBusy(true); setError(null); setResult(null);
    try {
      const res = await fetch('/api/scan', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ address: a, network }) });
      const json = await res.json();
      if (!res.ok) setError(json as ScanError); else setResult(json as ScanResult);
    } catch (err) {
      setError({ error: `Could not reach the scan service: ${err instanceof Error ? err.message : String(err)}` });
    } finally {
      setBusy(false);
    }
  }

  const net = networks.find((n) => n.key === (result?.network ?? network))!;

  return (
    <section>
      <form onSubmit={onSubmit} className="scan">
        <label htmlFor="address" className="sr-only">Address</label>
        <input id="address" name="address" placeholder="0x… any address, including your own" value={address} onChange={(e) => setAddress(e.target.value)}
          autoComplete="off" spellCheck={false} aria-invalid={error && !result ? true : undefined} aria-describedby={error ? 'scan-error' : undefined} />
        <label htmlFor="network" className="sr-only">Network</label>
        <select id="network" value={network} onChange={(e) => setNetwork(e.target.value)}>
          {networks.map((n) => <option key={n.key} value={n.key}>{n.name}</option>)}
        </select>
        <button type="submit" disabled={busy}>{busy ? 'Reading…' : 'Read the rulebook'}</button>
      </form>
      {busy && <p className="muted" aria-live="polite">Reading the full history. A busy address can take a minute.</p>}
      {error && (
        <div id="scan-error" role="alert" className="error-box">
          <p><strong>{error.coverageError ? 'Coverage error — no partial rulebook is shown.' : 'Scan failed.'}</strong> {error.error}</p>
          {error.gaps?.length ? <ul>{error.gaps.map((g, i) => <li key={i}>{g.source}: blocks {g.fromBlock.toLocaleString()}–{g.toBlock.toLocaleString()} — {g.reason}</li>)}</ul> : null}
        </div>
      )}
      {result && <RulebookView rb={result} explorer={net.explorer} cache={result.cache} />}
      {result && <ReviewScreen key={`${result.subject}:${result.tipBlock}`} rb={result} explorer={net.explorer} onChange={setChoice} />}
      {result && choice && <ProvisionFlow key={`${result.subject}:${result.network}`} choice={choice} network={result.network} />}
    </section>
  );
}
