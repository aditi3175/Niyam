import type { ReactNode } from 'react';
import Link from 'next/link';
import { PROOF } from '../proof-data';
import { short } from '../format';
import { DiffShort } from '../proven-strip';

/** One diagram: the drawing is a single image to assistive tech (its aria-label); the caption is text. */
function Fig({ id, label, caption, children }: { id: string; label: string; caption?: ReactNode; children: ReactNode }) {
  return (
    <figure className={`hiw-fig hiw-${id}`} data-hiw={id}>
      <div className="hiw-draw" role="img" aria-label={label}>{children}</div>
      {caption ? <figcaption>{caption}</figcaption> : null}
    </figure>
  );
}
const Arrow = () => <span className="hiw-arrow" aria-hidden />;

/** The shield with नियम as HTML text over it (never SVG text: Chrome can mis-shape Devanagari there). */
const Shield = () => (
  <div className="hiw-shield">
    <svg viewBox="0 0 80 92" aria-hidden="true" focusable="false"><path d="M40 2 L78 16 V46 C78 70 60 84 40 90 C20 84 2 70 2 46 V16 Z" /></svg>
    <span lang="sa">नियम</span>
  </div>
);

/** A: the scan reads your full history and proposes only what you have paid. */
export function HistoryFig() {
  const { payee, lookalike } = PROOF.proofAccount;
  return (
    <Fig id="history"
      label={`Your address, then its full Base mainnet history. Payee ${short(payee)}: in your rulebook. Look-alike ${short(lookalike)}: never proposed. Apps: only if you tick them.`}
      caption="Read-only: no wallet, no signing.">
      <div className="hiw-line">
        <div className="hiw-box"><span className="hiw-k">your address</span><code>0x…</code></div>
        <Arrow />
        <div className="hiw-box"><span className="hiw-k">full history</span><span>Base mainnet</span></div>
        <Arrow />
        <ul className="hiw-out">
          <li className="ok"><span className="hiw-mark">✓</span><span className="hiw-k">payee</span><code title={payee}>{short(payee)}</code><strong>in your rulebook</strong></li>
          <li className="bad"><span className="hiw-mark">✕</span><span className="hiw-k">look-alike</span><DiffShort a={lookalike} other={payee} /><strong>never proposed</strong></li>
          <li className="tick"><span className="hiw-mark">☐</span><span className="hiw-k">apps</span><strong>only if you tick them</strong></li>
        </ul>
      </div>
    </Fig>
  );
}

/** B: the account itself refuses anything not on the list, even with the owner's signature. */
export function KeepsFig() {
  const { payee, lookalike } = PROOF.proofAccount;
  const step = refusedStepId();
  return (
    <Fig id="keeps"
      label={`A payment goes through the Niyam guard. Listed payee ${short(payee)}: paid. Look-alike ${short(lookalike)}: refused even with the owner's signature. Vault waits one day; Spend has no wait; a rule change needs owner and broadcaster and is not time-locked; Niyam holds no key.`}>
      <div className="hiw-line">
        <div className="hiw-box"><span className="hiw-k">payment</span><span>owner signs</span></div>
        <Arrow />
        <Shield />
        <Arrow />
        <ul className="hiw-out">
          <li className="ok"><span className="hiw-mark">✓</span><span className="hiw-k">listed payee</span><code title={payee}>{short(payee)}</code><strong>paid</strong></li>
          <li className="bad"><span className="hiw-mark">✕</span><span className="hiw-k">look-alike</span><DiffShort a={lookalike} other={payee} />
            <strong>refused even with the owner&rsquo;s signature</strong>
            {step ? <Link href={`/proof#${step}`}>step {step} →</Link> : null}</li>
        </ul>
      </div>
      <ul className="hiw-chips">
        <li><b>Vault</b> · waits one day</li>
        <li><b>Spend</b> · no wait</li>
        <li><b>Rule change</b> · owner + broadcaster, not time-locked</li>
        <li><b>Niyam</b> · no key</li>
      </ul>
    </Fig>
  );
}

/** The proof step where the owner-signed payment to the look-alike was refused (from proof-data). */
export function refusedStepId(): string | undefined {
  return PROOF.groups.find((g) => g.id === 'refused')?.rows.find((r) => /TargetNotWhitelisted/.test(r.actual))?.id;
}
