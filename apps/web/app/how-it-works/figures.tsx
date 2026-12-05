import type { ReactNode } from 'react';
import Link from 'next/link';
import { PROOF } from '../proof-data';
import { short } from '../format';
import { Marked } from '../pair-block';

/** One How-it-works diagram: the drawing is a single image to assistive tech (its aria-label), the caption is text. */
function Fig({ id, label, caption, children }: { id: string; label: string; caption: ReactNode; children: ReactNode }) {
  return (
    <figure className={`hiw-fig hiw-${id}`} data-hiw={id}>
      <div className="hiw-draw" role="img" aria-label={label}>{children}</div>
      <figcaption>{caption}</figcaption>
    </figure>
  );
}
const Arrow = () => <span className="hiw-arrow" aria-hidden>→</span>;

export function ReadFig() {
  return (
    <Fig id="read" label="Your address, then its full Base mainnet history, sorted into payees, apps and look-alikes." caption="Read-only · no wallet · no signing.">
      <div className="hiw-flow">
        <div className="hiw-box"><span className="hiw-k">your address</span><code>0x…</code></div>
        <Arrow />
        <div className="hiw-box"><span className="hiw-k">full history</span><span>Base mainnet</span></div>
        <Arrow />
        <ul className="hiw-buckets">
          <li className="ok">payees</li>
          <li>apps</li>
          <li className="bad">look-alikes</li>
        </ul>
      </div>
    </Fig>
  );
}

export function ProposeFig() {
  const { payee, lookalike } = PROOF.proofAccount;
  return (
    <Fig id="propose" label={`Your payee ${short(payee)} goes in the list; the look-alike ${short(lookalike)} is never proposed.`}
      caption="Payees come from your own history. A planted look-alike is never proposed.">
      <div className="hiw-rows">
        <p className="hiw-row ok"><span className="hiw-mark">✓</span><code title={payee}>{short(payee)}</code><span className="hiw-k">your payee</span><Arrow /><strong>in the list</strong></p>
        <p className="hiw-row bad"><span className="hiw-mark">✕</span><Marked a={lookalike} other={payee} /><span className="hiw-k">look-alike</span><Arrow /><strong>never proposed</strong></p>
      </div>
    </Fig>
  );
}

export function AccountsFig() {
  return (
    <Fig id="accounts" label="Vault: every payment waits one day, listed payees only. Spend: no wait, listed payees only."
      caption="Every Vault payment waits one day and can be cancelled before it settles. Spend has no wait and no on-chain cap.">
      <div className="hiw-two">
        <div className="hiw-card">
          <svg viewBox="0 0 48 48" className="hiw-ico" aria-hidden><circle cx="24" cy="24" r="18" /><path d="M24 13 V24 L32 29" /></svg>
          <strong>Vault</strong>
          <span>waits one day</span>
          <span>listed payees only</span>
        </div>
        <div className="hiw-card">
          <svg viewBox="0 0 48 48" className="hiw-ico" aria-hidden><path d="M8 24 H36" /><path d="M29 16 l8 8 l-8 8" /></svg>
          <strong>Spend</strong>
          <span>no wait</span>
          <span>listed payees only</span>
        </div>
      </div>
    </Fig>
  );
}

export function KeysFig() {
  return (
    <Fig id="keys" label="Owner signs plus broadcaster submits: the rule change goes through. Owner alone: refused. Broadcaster alone: refused. Not time-locked. Niyam holds no key."
      caption={<>Rule changes need two keys and are not time-locked. Niyam holds no key. <Link href="/proof#rules">See it on /proof →</Link></>}>
      <div className="hiw-rows">
        <p className="hiw-row ok"><span className="hiw-key">owner signs</span><span className="hiw-plus">+</span><span className="hiw-key">broadcaster submits</span><Arrow /><span className="hiw-mark">✓</span><strong>rule change</strong></p>
        <p className="hiw-row bad"><span className="hiw-key">owner alone</span><Arrow /><span className="hiw-mark">✕</span><strong>refused</strong></p>
        <p className="hiw-row bad"><span className="hiw-key">broadcaster alone</span><Arrow /><span className="hiw-mark">✕</span><strong>refused</strong></p>
      </div>
      <p className="hiw-tags"><span>not time-locked</span><span>Niyam: no key</span></p>
    </Fig>
  );
}

export function CoversFig() {
  return (
    <Fig id="covers" label="ETH payments: enforced on-chain. ERC-20 tokens: not enforced, shown as a risk. Scans read Base mainnet; enforcement is on Base Sepolia."
      caption="Native ETH payments only.">
      <div className="hiw-rows">
        <p className="hiw-row ok"><span className="hiw-mark">✓</span><strong>ETH</strong><span>enforced on-chain</span></p>
        <p className="hiw-row bad"><span className="hiw-mark">✕</span><strong>ERC-20</strong><span>not enforced — shown as a risk</span></p>
      </div>
      <div className="hiw-flow">
        <div className="hiw-box"><span className="hiw-k">scan</span><span>Base mainnet</span></div>
        <Arrow />
        <div className="hiw-box"><span className="hiw-k">enforcement</span><span>Base Sepolia</span></div>
      </div>
    </Fig>
  );
}

/** The proof step where the owner-signed payment to the look-alike was refused (from proof-data). */
export function refusedStepId(): string | undefined {
  return PROOF.groups.find((g) => g.id === 'refused')?.rows.find((r) => /TargetNotWhitelisted/.test(r.actual))?.id;
}
