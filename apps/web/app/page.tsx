import { NETWORKS } from '@niyam/config';
import { ScanForm } from './scan-form';
import { ProvenStrip } from './proven-strip';
import { PROOF, RUNS_LINE } from './proof-data';
import { PairBlock } from './pair-block';
import { GITHUB_URL } from './links';

export default function Home() {
  const stats = [
    // totals across every recorded on-chain run (proof-data.totals), named in the line under the stats
    { n: PROOF.totals.steps, label: 'steps on-chain' },
    { n: PROOF.totals.failed, label: 'failed' },
    { n: PROOF.totals.refused, label: 'attempts refused', hot: true },
    { n: 0, label: 'keys held by Niyam' },
  ];
  return (
    <main id="main" className="home">
      <ScanForm
        networks={Object.values(NETWORKS).map((n) => ({ key: n.key, name: n.name, explorer: n.explorer }))}
        hero={<>
          <h1>Pay only who you&rsquo;ve paid before.</h1>
          <p className="sub">Everything else is refused on-chain — even with your signature.</p>
        </>}
        afterHero={<>
          <PairBlock />
          <ul className="stats" aria-label="The proof in numbers">
            {stats.map((s) => (
              <li key={s.label} className={s.hot ? 'hot' : undefined}>
                <strong>{s.n}</strong>
                <span>{s.label}</span>
              </li>
            ))}
          </ul>
          <p className="stats-runs">Across {PROOF.totals.runs} on-chain runs on Base Sepolia: {RUNS_LINE}.</p>
          <p className="powered">
            Enforced on-chain by a <a href="https://bloxchain.app/" target="_blank" rel="noreferrer">Bloxchain</a> account on Base Sepolia.
          </p>
          <p className="trust">
            In <a href={`${GITHUB_URL}/blob/main/${PROOF.survey.file}`} target="_blank" rel="noreferrer">our survey of {PROOF.survey.subjects} active Base wallets</a>,{' '}
            {PROOF.survey.withLookalikePair} had a look-alike pair in their history.
          </p>
          <ProvenStrip />
          <details className="scope">
            <summary>Scope</summary>
            <p>
              Native ETH only: ERC-20 recipients are not enforced by the guard, so token approvals and transfers are shown as
              risks. The scan reads <strong>Base mainnet</strong> history; the governed accounts are deployed on{' '}
              <strong>Base Sepolia (84532)</strong>. No wallet is needed to scan, and nothing is written.
            </p>
          </details>
        </>}
      />
    </main>
  );
}
