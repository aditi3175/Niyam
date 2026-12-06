import type { Metadata } from 'next';
import Link from 'next/link';
import { HistoryFig, KeepsFig, StepsFig } from './figures';
import { pageMeta } from '../page-meta';

export const metadata: Metadata = pageMeta('How it works', 'Niyam reads an address’s history, proposes the payees, and the account refuses everything else on-chain.');

/** Three pictures: your history becomes the rules; the account keeps them; what you do. Every fact is one /proof shows. */
export default function HowItWorks() {
  return (
    <main id="main" className="reading hiw">
      <h1>How it works</h1>
      <section aria-labelledby="hiw-1"><h2 id="hiw-1"><span className="n">1</span> Your history becomes the rules</h2><HistoryFig /></section>
      <section aria-labelledby="hiw-2"><h2 id="hiw-2"><span className="n">2</span> The account keeps them</h2><KeepsFig /></section>
      <section aria-labelledby="hiw-3"><h2 id="hiw-3"><span className="n">3</span> What you do</h2><StepsFig /></section>
      <p className="hiw-scope">ETH only — ERC-20 isn&rsquo;t enforced, it&rsquo;s shown as a risk. Scans read Base mainnet; enforcement is on Base Sepolia.</p>
      <p className="read-end"><Link className="btn primary" href="/">Scan an address</Link> <Link className="btn" href="/proof">See the proof</Link></p>
    </main>
  );
}
