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
      label={`A payment goes through the account's guard. Listed payee ${short(payee)}: paid. Look-alike ${short(lookalike)}: refused even with the owner's signature. Vault waits one day; Spend has no wait; a rule change needs owner and broadcaster and is not time-locked; Niyam holds no key; your agent can request a payment but can't pay.`}
      caption="Niyam proposes the rules (no key) · you sign · a separate key submits · the contract refuses the rest.">
      <div className="hiw-line">
        <div className="hiw-box"><span className="hiw-k">payment</span><span>owner signs</span></div>
        <Arrow />
        <Shield />
        <Arrow />
        <ul className="hiw-out">
          <li className="ok"><span className="hiw-mark">✓</span><span className="hiw-k">listed payee</span><code title={payee}>{short(payee)}</code><strong>paid</strong></li>
          <li className="bad"><span className="hiw-mark">✕</span><span className="hiw-k">look-alike</span><DiffShort a={lookalike} other={payee} />
            <strong>refused even with the owner&rsquo;s signature</strong>
            {step ? <Link href={`/proof#${step}`}>see it refused →</Link> : null}</li>
        </ul>
      </div>
      <ul className="hiw-chips">
        <li><b>Vault</b> · waits one day</li>
        <li><b>Spend</b> · no wait</li>
        <li><b>Rule change</b> · owner + broadcaster, not time-locked</li>
        <li><b>Niyam</b> · no key</li>
        <li><Link href="/proof#agent"><b>Your agent</b> · can request, can&rsquo;t pay</Link></li>
      </ul>
    </Fig>
  );
}

/** The proof step where the owner-signed payment to the look-alike was refused (from proof-data). */
export function refusedStepId(): string | undefined {
  return PROOF.groups.find((g) => g.id === 'refused')?.rows.find((r) => /TargetNotWhitelisted/.test(r.actual))?.id;
}

const STEPS = [
  { t: 'Scan', s: 'paste any address', need: 'no wallet · read-only', icon: <><circle cx="11" cy="11" r="6.5" /><path d="M16 16l5 5" /></> },
  { t: 'Review', s: 'see the rules it proposes', need: 'nothing signed yet', icon: <><path d="M6 7h12M6 12h12M6 17h8" /></> },
  { t: 'Mint', s: 'Vault and Spend accounts', need: 'your wallet · Base Sepolia', icon: <><rect x="4" y="7" width="16" height="13" rx="2.5" /><path d="M12 10.5v6M9 13.5h6M8 7V5.5a4 4 0 0 1 8 0V7" /></> },
  { t: 'Approve & read back', s: 'put the rules on-chain, then check', need: 'owner signs · broadcaster submits', icon: <path d="M5 12.5l4.5 4.5L19 7.5" /> },
];

/** C: what the visitor does, and what each step needs from them (the same steps as /provision, plus the scan). */
export function StepsFig() {
  return (
    <Fig id="steps"
      label={STEPS.map((s, i) => `${i + 1}. ${s.t}: ${s.s}; ${s.need}.`).join(' ')}
      caption="Only minting and approving use your wallet. Niyam holds no key at any step.">
      <div className="hiw-steps-wrap"><ol className="pflow hiw-steps">
        {STEPS.map((s) => (
          <li key={s.t} className="pc">
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">{s.icon}</svg>
            <span className="pc-t">{s.t}</span>
            <span className="pc-s">{s.s}</span>
            <span className="pc-need">{s.need}</span>
          </li>
        ))}
      </ol></div>
    </Fig>
  );
}
