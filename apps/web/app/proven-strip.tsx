import Link from 'next/link';
import { PROOF } from './proof-data';
import { short, shorten } from './format';

/** Three results from the committed evidence (docs/onchain), not typed here. */
export function ProvenStrip() {
  const { allowed, refused, rules } = PROOF.hero;
  return (
    <section className="proven" aria-labelledby="proven-h">
      <h2 id="proven-h">Proven on-chain (Base Sepolia) <Link href="/proof">every result →</Link></h2>
      <div className="cards">
        <article className="card ok" data-proven="allowed">
          <h3><span aria-hidden>✅</span> {allowed.title}</h3>
          <p className="result-line">{shorten(allowed.result)}</p>
          <a href={allowed.link} target="_blank" rel="noreferrer">Basescan ↗</a>
        </article>
        <article className="card bad" data-proven="refused">
          <h3><span aria-hidden>⛔</span> {refused.title}</h3>
          <p className="result-line">{shorten(refused.result)}</p>
          <div className="pair-short" data-pair="">
            <div><span className="lbl">listed payee</span> <ShortDiff a={PROOF.proofAccount.payee} other={PROOF.proofAccount.lookalike} /></div>
            <div><span className="lbl">look-alike</span> <ShortDiff a={PROOF.proofAccount.lookalike} other={PROOF.proofAccount.payee} /></div>
          </div>
          <p className="who">Valid owner signature. Refused anyway.</p>
          <a href={refused.link} target="_blank" rel="noreferrer">Basescan ↗</a>
        </article>
        <article className="card" data-proven="rules">
          <h3><span aria-hidden>🔑</span> {rules.title}</h3>
          <p className="result-line">{rules.result}</p>
          <Link href={rules.link}>See each attempt on /proof →</Link>
        </article>
      </div>
    </section>
  );
}

/** Truncated (0x1234…abcd), with each shown character that differs from `other` at the same position marked. */
function ShortDiff({ a, other }: { a: string; other: string }) {
  const s = short(a);
  const idx = (i: number) => (i < 6 ? i : 42 - (s.length - i));
  return <code title={a}>{[...s].map((ch, i) => (ch !== '…' && ch.toLowerCase() !== (other[idx(i)] ?? '').toLowerCase() ? <mark key={i}>{ch}</mark> : ch))}</code>;
}
