'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { Rulebook } from '@niyam/author';
import { ReviewScreen, type ReviewChoice } from './review-screen';
import { ProvisionFlow } from './provision-flow';
import { ScanErrorBox } from './scan-form';
import { exampleFor, scanPath, type Net, type ScanResult } from './scan-data';
import { ScanProgress, useScan, keptScan } from './scan-view';
import { kept, short } from './format';

/** Payees each account would whitelist, from the batches the review encodes. */
function payeesIn(rb: Rulebook, approved?: string[]) {
  const ids = new Set(rb.payees.map((p) => p.id));
  return (approved ?? []).filter((id) => ids.has(id)).length;
}

/** The two accounts, side by side: what each is for, and how many payees it would allow. */
export function TwoAccounts({ vault, spend }: { vault: number; spend: number }) {
  return (
    <ul className="two-accounts" aria-label="Your two accounts">
      <li><h3>Vault</h3><p>Savings</p><p><span aria-hidden>⏱</span> every payment waits one day</p><p><strong>{vault}</strong> {vault === 1 ? 'payee' : 'payees'}</p></li>
      <li><h3>Spend</h3><p>Everyday</p><p>no wait</p><p><strong>{spend}</strong> {spend === 1 ? 'payee' : 'payees'}</p></li>
    </ul>
  );
}

/** /scan/[network]/[address]/setup: check what gets signed, then mint and sign from your own wallet. */
export function SetupView({ net, address, live }: { net: Net; address: string; live: boolean }) {
  const example = live ? null : exampleFor(net.key, address);
  // the scan this tab already ran (the result page keeps it); read after mount, so server and browser render the same
  const [saved, setSaved] = useState<ScanResult | null | undefined>(example ? null : undefined);
  useEffect(() => { if (!example) setSaved(kept.get<ScanResult>(keptScan(net.key, address)) ?? null); }, [net.key, address]); // eslint-disable-line react-hooks/exhaustive-deps
  const s = useScan(net, address, !!example || saved !== null);
  const rb: Rulebook | null = example?.rulebook ?? saved ?? s.result;
  const [choice, setChoice] = useState<ReviewChoice | null>(null);

  return (
    <main className="wide setup-page">
      <p className="back"><Link href={scanPath(net.key, address, live)}>← Back to results</Link></p>
      <header className="page-hero">
        <h1>Set up your two accounts</h1>
        <p className="sub">On Base Sepolia, from your own wallet. Niyam never holds a key.</p>
        <p className="small">Rules from <code title={address}>{short(address)}</code>{example ? ' (example)' : ''} · not needed to judge Niyam: the deployed accounts are on <Link href="/proof">Proof</Link>.</p>
      </header>

      {!rb && s.busy && saved === null ? <ScanProgress phases={s.phases} elapsed={s.elapsed} /> : null}
      {!rb && s.error ? <ScanErrorBox error={s.error} onRetry={() => void s.retry()} /> : null}

      {rb ? (
        <>
          <TwoAccounts vault={payeesIn(rb, choice?.vault?.approved)} spend={payeesIn(rb, choice?.spend?.approved)} />
          <section className="setup-step" aria-labelledby="check-h">
            <h2 id="check-h">1 · Check what you&apos;ll sign</h2>
            <ReviewScreen key={`${rb.subject}:${rb.tipBlock}`} rb={rb} explorer={net.explorer} onChange={setChoice} remember={`${rb.network}:${rb.subject}:${rb.tipBlock}`} />
          </section>
          <section className="setup-step" aria-labelledby="mint-h">
            <h2 id="mint-h">2 · Mint and sign</h2>
            {choice ? <ProvisionFlow key={rb.subject} choice={choice} network="base-sepolia" remember={rb.subject} /> : null}
          </section>
        </>
      ) : null}
    </main>
  );
}
