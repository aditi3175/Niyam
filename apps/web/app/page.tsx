import { NETWORKS } from '@niyam/config';
import { ScanForm } from './scan-form';

export default function Home() {
  return (
    <main>
      <header>
        <p className="mark" lang="hi">नियम</p>
        <h1>Niyam</h1>
        <p className="lede">
          Paste any address. Niyam reads its history and proposes the rulebook a governed account would
          enforce: who you actually pay, what you actually call, and the look-alikes already in your history.
        </p>
        <p className="muted small">
          Enforced on-chain: native-ETH payments to the payees listed, and contract calls per function. Token approvals
          and ERC-20 transfers are shown as risks — the Bloxchain guard does not enforce ERC-20 recipients.
        </p>
        <p className="muted small">
          The scan reads <strong>Base mainnet</strong> history, read-only. Niyam&apos;s governed accounts are deployed on
          <strong> Base Sepolia (84532)</strong>: provisioning below mints there.
        </p>
        <p className="muted">No wallet. No signature. Nothing is written.</p>
      </header>

      <ScanForm networks={Object.values(NETWORKS).map((n) => ({ key: n.key, name: n.name, explorer: n.explorer }))} />

      <footer className="muted">
        Niyam can propose and it can refuse. It can never move value.
      </footer>
    </main>
  );
}
