import Link from 'next/link';
import { PROOF } from './proof-data';

/** 0xC865…fd43, with only the characters that differ from `other` (case ignored) marked. */
export function DiffShort({ a, other }: { a: string; other: string }) {
  const ch = (i: number) => (a[i]!.toLowerCase() === other[i]?.toLowerCase() ? a[i] : <mark key={i} className="pv-diff">{a[i]}</mark>);
  return <code className="pv-addr" title={a}>{[0, 1, 2, 3, 4, 5].map(ch)}…{[38, 39, 40, 41].map(ch)}</code>;
}

const Icon = ({ kind }: { kind: 'ok' | 'bad' | 'lock' }) => (
  <svg className="pv-icon" viewBox="0 0 40 40" aria-hidden="true" focusable="false">
    <circle cx="20" cy="20" r="19" />
    {kind === 'ok' ? <path d="M12 20.5l5.5 5.5L28.5 14" />
      : kind === 'bad' ? <path d="M13.5 13.5l13 13M26.5 13.5l-13 13" />
      : <><rect x="12" y="18" width="16" height="12" rx="2.5" /><path d="M15.5 18v-3.5a4.5 4.5 0 0 1 9 0V18" /></>}
  </svg>
);

/** Three results from the committed evidence (docs/onchain), as one connected row: paid, refused, locked. */
export function ProvenStrip() {
  const { allowed, refused, rules } = PROOF.hero;
  const { payee, lookalike } = PROOF.proofAccount;
  const ofN = rules.result.match(/(\d+) of (\d+)/);
  return (
    <section className="proven" aria-labelledby="proven-h">
      <h2 id="proven-h" data-reveal>Proven on-chain · Base Sepolia</h2>
      <ol className="pv-row" data-reveal>
        <li className="pv ok" data-proven="allowed">
          <Icon kind="ok" />
          <p className="pv-word">PAID</p>
          <p className="pv-line">listed payee, owner signed</p>
          <a className="ext" href={allowed.link} target="_blank" rel="noreferrer">Basescan ↗</a>
        </li>
        <li className="pv bad" data-proven="refused">
          <Icon kind="bad" />
          <p className="pv-word">REFUSED</p>
          <p className="pv-line">one-character look-alike, owner signed · 0 moved</p>
          <p className="pv-pair"><DiffShort a={payee} other={lookalike} /> <span className="pv-vs">vs</span> <DiffShort a={lookalike} other={payee} /></p>
          <a className="ext" href={refused.link} target="_blank" rel="noreferrer">Basescan ↗</a>
        </li>
        <li className="pv lock" data-proven="rules">
          <Icon kind="lock" />
          <p className="pv-word">LOCKED</p>
          <p className="pv-line">one key alone can&rsquo;t change the rules{ofN ? ` (${ofN[1]} of ${ofN[2]} refused)` : ''}</p>
          <Link href="/proof#keys">Who holds which key →</Link>
        </li>
      </ol>
      <p className="home-agent"><Link href="/proof#agent">Your agent can ask. Only you can pay. →</Link></p>
      <p className="pv-all"><Link href="/proof#steps">All {PROOF.run.steps} steps →</Link></p>
    </section>
  );
}
