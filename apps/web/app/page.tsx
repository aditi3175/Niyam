import { NETWORKS } from '@niyam/config';
import { ScanForm } from './scan-form';
import { ProvenStrip } from './proven-strip';

export default function Home() {
  return (
    <main>
      <header className="hero">
        <p className="mark" lang="hi">नियम</p>
        <h1>Niyam</h1>
        <p className="lede">
          Your account refuses a payment to any address outside your own rulebook: on-chain, even with a valid signature.
        </p>
        <p className="sub muted">Paste any address. Niyam reads its history and proposes that rulebook. No wallet, nothing written.</p>
        <details className="scope">
          <summary>Scope</summary>
          <p>
            Native ETH only: ERC-20 recipients are not enforced by the guard, so token approvals and transfers are shown as
            risks. The scan reads <strong>Base mainnet</strong> history; the governed accounts are deployed on{' '}
            <strong>Base Sepolia (84532)</strong>.
          </p>
        </details>
      </header>

      <ProvenStrip />

      <ScanForm networks={Object.values(NETWORKS).map((n) => ({ key: n.key, name: n.name, explorer: n.explorer }))} />

      <footer className="muted">
        Niyam can propose and it can refuse. It can never move value.
      </footer>
    </main>
  );
}
