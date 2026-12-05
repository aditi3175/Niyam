import Link from 'next/link';
import { PROOF } from './proof-data';
import { shorten } from './format';
import { ShortDiff } from './addr-diff';

/** Three results from the committed evidence (docs/onchain), not typed here. Numbered १ २ ३. */
export function ProvenStrip() {
  const { allowed, refused, rules } = PROOF.hero;
  return (
    <section className="proven" aria-labelledby="proven-h">
      <h2 id="proven-h" data-reveal>Proven on-chain · Base Sepolia</h2>
      <div className="cards">
        <article className="card ok" data-proven="allowed" data-reveal>
          <p className="num" aria-hidden>१</p>
          <h3>Pay only who you pay.</h3>
          <p>Payees come from your own history. A planted look-alike is never proposed.</p>
          <p className="result-line">{shorten(allowed.result)}</p>
          <a href={allowed.link} target="_blank" rel="noreferrer">Basescan ↗</a>
        </article>
        <article className="card bad" data-proven="refused" data-reveal style={{ ['--d' as string]: 1 }}>
          <p className="num" aria-hidden>२</p>
          <h3>A signature is not enough.</h3>
          <p>A payment to a one-character look-alike, on Base Sepolia. Money moved: 0.</p>
          <div className="pair-short" data-pair="">
            <div><span className="lbl">listed payee</span> <ShortDiff a={PROOF.proofAccount.payee} other={PROOF.proofAccount.lookalike} /> <span className="tick">✓</span></div>
            <div><span className="lbl">look-alike</span> <ShortDiff a={PROOF.proofAccount.lookalike} other={PROOF.proofAccount.payee} /> <span className="cross">✕ refused</span></div>
          </div>
          <p className="result-line">{shorten(refused.result)}</p>
          <p className="who">Valid owner signature. Refused anyway.</p>
          <a href={refused.link} target="_blank" rel="noreferrer">Basescan ↗</a>
        </article>
        <article className="card" data-proven="rules" data-reveal style={{ ['--d' as string]: 2 }}>
          <p className="num" aria-hidden>३</p>
          <h3>No one key changes the rules.</h3>
          <p>{rules.result}. Niyam itself holds no key at all.</p>
          <Link href={rules.link}>All {PROOF.run.steps} proof steps →</Link>
        </article>
      </div>
      <p className="more-link"><Link href="/how-it-works">How it works →</Link></p>
    </section>
  );
}
