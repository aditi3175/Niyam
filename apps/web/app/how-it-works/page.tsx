import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'How it works',
  description: 'Niyam reads an address’s history, proposes the payees, and the account refuses everything else on-chain.',
};

/** Facts only, each one stated elsewhere on the site or proven on /proof. */
const STEPS: { t: string; d: React.ReactNode }[] = [
  { t: 'Read', d: <>Niyam reads an address’s full Base mainnet history. Read-only: no wallet, no signing.</> },
  { t: 'Propose', d: <>Payees come from your own history. A planted look-alike is never proposed.</> },
  { t: 'Review', d: <>Every decoded call of both rule batches is on screen before anything is signed.</> },
  { t: 'Enforce', d: <>The account refuses any payment outside the list, even with the owner’s signature (<Link href="/proof#refused">proof</Link>).</> },
];

export default function HowItWorks() {
  return (
    <main id="main" className="reading">
      <h1>How it works</h1>
      <p className="lede">Your history becomes the rules. The account keeps them.</p>

      <ol className="steps-read">
        {STEPS.map((s, i) => (
          <li key={s.t}><span className="n" aria-hidden>{i + 1}</span><div><h2>{s.t}</h2><p>{s.d}</p></div></li>
        ))}
      </ol>

      <h2 id="accounts">Two accounts</h2>
      <dl className="facts-read">
        <dt>Vault</dt><dd>Every Vault payment waits one day, and can be cancelled before it settles.</dd>
        <dt>Spend</dt><dd>No wait. Listed payees only. No on-chain spending cap: the balance is the limit.</dd>
        <dt>Rules</dt><dd>Rule changes need two keys: the owner signs, the broadcaster submits. They are not time-locked (<Link href="/proof#rules">proof</Link>).</dd>
        <dt>Keys</dt><dd>Niyam holds no key and moves no money.</dd>
      </dl>

      <h2 id="covers">What it covers</h2>
      <ul className="covers-read">
        <li><span className="ok" aria-hidden>✓</span> ETH payments, enforced on-chain.</li>
        <li><span className="bad" aria-hidden>✕</span> ERC-20 tokens: not enforced; shown as risks.</li>
        <li><span aria-hidden>·</span> Scans read Base mainnet history. Enforcement is on Base Sepolia.</li>
      </ul>

      <p className="read-end"><Link className="btn primary" href="/">Scan an address</Link> <Link href="/proof">See the proof →</Link></p>
    </main>
  );
}
