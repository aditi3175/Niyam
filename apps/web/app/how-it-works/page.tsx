import type { Metadata } from 'next';
import Link from 'next/link';
import { GuardDiagram } from '../guard-diagram';
import { ReadFig, ProposeFig, AccountsFig, KeysFig, CoversFig, refusedStepId } from './figures';

export const metadata: Metadata = {
  title: 'How it works',
  description: 'Niyam reads an address’s history, proposes the payees, and the account refuses everything else on-chain.',
};

/** Six pictures, few words; every fact is one the site states elsewhere or /proof shows. */
export default function HowItWorks() {
  const step = refusedStepId();
  return (
    <main id="main" className="reading hiw">
      <h1>How it works</h1>
      <p className="lede">Your history becomes the rules. The account keeps them.</p>

      <section aria-labelledby="hiw-1"><h2 id="hiw-1"><span className="n">1</span> Read</h2><ReadFig /></section>
      <section aria-labelledby="hiw-2"><h2 id="hiw-2"><span className="n">2</span> Propose</h2><ProposeFig /></section>
      <section aria-labelledby="hiw-3" className="hiw-enforce" data-hiw="enforce">
        <h2 id="hiw-3"><span className="n">3</span> Enforce</h2>
        <GuardDiagram caption={<>Refused on-chain, even with the owner’s signature{step ? <> — <Link href={`/proof#step-${step}`}>step {step} on /proof</Link></> : null}.</>} />
      </section>
      <section aria-labelledby="hiw-4"><h2 id="hiw-4"><span className="n">4</span> Two accounts</h2><AccountsFig /></section>
      <section aria-labelledby="hiw-5"><h2 id="hiw-5"><span className="n">5</span> Two keys</h2><KeysFig /></section>
      <section aria-labelledby="hiw-6"><h2 id="hiw-6"><span className="n">6</span> What it covers</h2><CoversFig /></section>

      <p className="read-end"><Link className="btn primary" href="/">Scan an address</Link> <Link className="btn" href="/proof">See the proof</Link></p>
    </main>
  );
}
