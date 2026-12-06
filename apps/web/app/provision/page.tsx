import type { Metadata } from 'next';
import Link from 'next/link';
import { NETWORKS } from '@niyam/config';
import { ScanForm } from '../scan-form';
import { pageMeta } from '../page-meta';
import { CheckAccounts } from '../check-account';

export const metadata: Metadata = pageMeta('Provision your own accounts', 'Mint a time-locked Vault and a fast Spend account from your own wallet, with the rules Niyam read from your history.');

/** Scan (or open an example), then three steps: review, mint, approve and read back. */
export default async function ProvisionPage({ searchParams }: { searchParams: Promise<{ address?: string; example?: string }> }) {
  const q = await searchParams;
  return (
    <main id="main" className="prov-page">
      <header className="page-hero">
        <p className="kicker">provision · Base Sepolia · your wallet, your keys</p>
        <h1>Put the rules on your own accounts.</h1>
        <p className="sub">Optional: <Link href="/proof">the proof</Link> already shows it working on Base Sepolia.</p>
      </header>
      <ScanForm provision initialAddress={q.address ?? ''} initialExample={q.example}
        networks={Object.values(NETWORKS).map((n) => ({ key: n.key, name: n.name, explorer: n.explorer }))} />
      <CheckAccounts />
    </main>
  );
}
