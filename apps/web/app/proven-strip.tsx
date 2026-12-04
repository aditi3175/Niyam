import Link from 'next/link';
import { PROOF } from './proof-data';
import { shorten } from './format';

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
          {refused.sender ? <p className="who">{refused.sender}: a valid owner signature</p> : null}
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
