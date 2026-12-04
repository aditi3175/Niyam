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
        <p className="muted">No wallet. No signature. Nothing is written.</p>
      </header>

      <ScanForm networks={Object.values(NETWORKS).map((n) => ({ key: n.key, name: n.name }))} />

      <footer className="muted">
        Niyam can propose and it can refuse. It can never move value.
      </footer>
    </main>
  );
}
