import type { Metadata } from 'next';
import Link from 'next/link';
import { NETWORKS } from '@niyam/config';
import { ScanForm } from '../scan-form';
import { PROOF } from '../proof-data';
import { short } from '../format';

export const metadata: Metadata = {
  title: 'Provision your own accounts',
  description: 'Mint a time-locked Vault and a fast Spend account from your own wallet, with the rules Niyam read from your history.',
};

/** Scan (or open an example), then three steps: review, mint, approve and read back. */
export default async function ProvisionPage({ searchParams }: { searchParams: Promise<{ address?: string; example?: string }> }) {
  const q = await searchParams;
  const { vault, spend } = PROOF.accounts;
  return (
    <main id="main" className="prov-page">
      <header className="page-hero">
        <p className="kicker">provision · Base Sepolia · your wallet, your keys</p>
        <h1>Put the rules on your own accounts.</h1>
        <p className="sub">Optional — to judge Niyam, <Link href="/proof">see the proof</Link>.</p>
      </header>
      <ScanForm provision initialAddress={q.address ?? ''} initialExample={q.example}
        networks={Object.values(NETWORKS).map((n) => ({ key: n.key, name: n.name, explorer: n.explorer }))} />
      <p className="prov-deployed">
        <Link href="/proof">Already deployed for the proof: Vault <code title={vault.address}>{short(vault.address)}</code> · Spend <code title={spend.address}>{short(spend.address)}</code></Link>
      </p>
    </main>
  );
}
