import { PROOF } from './proof-data';
import { short } from './format';

/** Characters of the shortened look-alike that differ from the payee (case counts: the checksum case is part of
 * what the eye compares). */
export function Marked({ a, other }: { a: string; other: string }) {
  const s = short(a), o = short(other);
  return (
    <code title={a}>
      {[...s].map((ch, i) => (ch !== o[i] ? <mark key={i} className="diff-ch">{ch}</mark> : ch))}
    </code>
  );
}

/** The proof account's listed payee and its one-character look-alike (step 3b), from proof-data. */
export function PairBlock() {
  const { payee, lookalike } = PROOF.proofAccount;
  return (
    <div className="pair-block" data-pair-block="">
      <p className="kept"><span className="pb-mark" aria-hidden>✓</span> <span className="pb-word">kept</span> <code title={payee}>{short(payee)}</code> <span className="pb-note">— your payee</span></p>
      <p className="refused"><span className="pb-mark" aria-hidden>✕</span> <span className="pb-word">refused</span> <Marked a={lookalike} other={payee} /> <span className="pb-note">— look-alike, owner signed, 0 moved</span></p>
    </div>
  );
}
