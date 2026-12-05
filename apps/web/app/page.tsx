import Link from 'next/link';
import { NETWORKS } from '@niyam/config';
import { ScanBox, FocusScan } from './scan-form';
import { LookalikeTrap, HowItWorks, RefusedGrid, KeysDiagram, LookalikePayment } from './home-diagrams';
import { PROOF } from './proof-data';

/** The landing page: the answer in the hero, then the problem, the fix, the proof, and the scan again. */
export default function Home() {
  return (
    <main className="home">
      <header className="hero" id="top">
        <p className="kicker" data-reveal>niyam (Sanskrit): rule, discipline, a rule kept</p>
        <p className="wordmark" lang="hi" aria-hidden="true" data-reveal>नियम</p>
        <h1 data-reveal style={{ ['--d' as string]: 1 }}>Pay only who you&apos;ve paid before. <em>Everything else is refused.</em></h1>
        <p className="sub" data-reveal style={{ ['--d' as string]: 2 }}>
          ETH payments, enforced on-chain by a <a href="https://bloxchain.app/" target="_blank" rel="noreferrer">Bloxchain</a> account on Base Sepolia.
        </p>
        <div data-reveal style={{ ['--d' as string]: 3 }}>
          <ScanBox networks={Object.values(NETWORKS).map((n) => ({ key: n.key, name: n.name, explorer: n.explorer }))} />
        </div>
      </header>

      <section className="band" aria-labelledby="problem-h">
        <h2 id="problem-h" data-reveal>The look-alike trap</h2>
        <p className="lead" data-reveal>A scammer plants an address that looks like your payee.</p>
        <div data-reveal><LookalikeTrap /></div>
      </section>

      <section className="band" aria-labelledby="fix-h">
        <h2 id="fix-h" data-reveal>Niyam writes your rules</h2>
        <p className="lead" data-reveal>The account enforces them. Niyam holds no key.</p>
        <div data-reveal><HowItWorks /></div>
      </section>

      <section className="band" aria-labelledby="proof-h">
        <h2 id="proof-h" data-reveal>Proven on Base Sepolia</h2>
        <p className="lead" data-reveal>Real transactions. Open any one on Basescan.</p>
        <div className="proof-figs">
          <div data-reveal><RefusedGrid /></div>
          <div data-reveal><KeysDiagram /></div>
          <div data-reveal><LookalikePayment /></div>
        </div>
        <p className="proof-total" data-reveal><strong>{PROOF.run.steps}</strong> steps · <strong>{PROOF.run.failed}</strong> failed · <Link href="/proof">Full proof →</Link></p>
      </section>

      <section className="band cta" aria-labelledby="cta-h">
        <h2 id="cta-h">Check your own address</h2>
        <p className="lead">Read-only. No wallet needed.</p>
        <FocusScan />
      </section>
    </main>
  );
}
