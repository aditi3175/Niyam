import type { Metadata } from 'next';
import Link from 'next/link';
import { NETWORKS } from '@niyam/config';
import { ScanForm } from '../scan-form';

export const metadata: Metadata = { title: 'Niyam — provision your own accounts' };

export default async function ProvisionPage({ searchParams }: { searchParams: Promise<{ address?: string; example?: string }> }) {
  const q = await searchParams;
  return (
    <main>
      <h1>Provision</h1>
      <p className="lede">
        For your own accounts. Judges don&apos;t need this; the deployed accounts are on <Link href="/proof">/proof</Link>.
      </p>
      <p className="muted small">
        Scan an address (or open an example), review the batches, then mint a Vault and a Spend account on Base Sepolia from
        your own wallet. Niyam holds no key.
      </p>
      <ScanForm provision initialAddress={q.address ?? ''} initialExample={q.example}
        networks={Object.values(NETWORKS).map((n) => ({ key: n.key, name: n.name, explorer: n.explorer }))} />
    </main>
  );
}
