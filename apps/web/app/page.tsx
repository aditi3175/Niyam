import { NETWORKS } from '@niyam/config';
import { ScanBox } from './scan-form';
import { ProvenStrip } from './proven-strip';
import { GuardDiagram } from './guard-diagram';
import { CountUp } from './motion';
import { PROOF, REFUSED_ATTEMPTS } from './proof-data';

export default function Home() {
  const stats = [
    { n: PROOF.run.steps, label: 'on-chain proof steps' },
    { n: PROOF.run.failed, label: 'failed' },
    { n: REFUSED_ATTEMPTS, label: 'attempts refused by the account' },
    { n: 0, label: 'keys held by Niyam' },
  ];
  return (
    <main className="home">
      <header className="hero">
        <div className="hero-art">
          <p className="wordmark" lang="hi" aria-hidden="true">नियम</p>
          <GuardDiagram />
        </div>
        <div className="hero-copy">
          <p className="kicker" data-reveal>niyam (Sanskrit): rule, discipline, a rule kept</p>
          <h1 data-reveal style={{ ['--d' as string]: 1 }}>Rules your account keeps, <em>even when you don&rsquo;t.</em></h1>
          <p className="sub" data-reveal style={{ ['--d' as string]: 2 }}>
            Niyam reads how you actually pay and writes it down. The account then refuses anything outside it, on-chain,
            even with your own signature.
          </p>
          <p className="powered" data-reveal style={{ ['--d' as string]: 2 }}>
            Enforced on-chain by a <a href="https://bloxchain.app/" target="_blank" rel="noreferrer">Bloxchain</a> BasicAccount guard on Base
          </p>
          <div data-reveal style={{ ['--d' as string]: 3 }}>
            <ScanBox networks={Object.values(NETWORKS).map((n) => ({ key: n.key, name: n.name, explorer: n.explorer }))} />
          </div>
        </div>
      </header>
      <>
          <ul className="stats" aria-label="The proof in numbers">
            {stats.map((s, i) => (
              <li key={s.label} data-reveal style={{ ['--d' as string]: i }}>
                <strong><CountUp to={s.n} /></strong>
                <span>{s.label}</span>
              </li>
            ))}
          </ul>
          <ProvenStrip />
          <details className="scope">
            <summary>Scope</summary>
            <p>
              Native ETH only: ERC-20 recipients are not enforced by the guard, so token approvals and transfers are shown as
              risks. The scan reads <strong>Base mainnet</strong> history; the governed accounts are deployed on{' '}
              <strong>Base Sepolia (84532)</strong>. No wallet is needed to scan, and nothing is written.
            </p>
          </details>
      </>

    </main>
  );
}
