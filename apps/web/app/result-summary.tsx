import type { Hazard, Rulebook } from '@niyam/author';
import { LookalikeCards } from './rulebook-view';
import { short } from './format';
import { RulebookDiagram, PayeeChart } from './rulebook-diagram';

/** The planted look-alike pairs: the one thing a first-time reader should see, shown in the summary. */
export const plantedOf = (rb: Rulebook): Hazard[] => rb.hazards.filter((z) => z.verdict === 'planted').slice(0, 2);

/**
 * The answer first, in plain words: what this account could pay, what it would refuse, what was left out. The full
 * rulebook and the decoded batches follow, folded, for anyone who wants to check them.
 */
export function ResultSummary({ rb, explorer }: { rb: Rulebook; explorer: string }) {
  const shown = plantedOf(rb);
  return (
    <section className="answer" aria-labelledby="answer-h" data-answer="">
      <h2 id="answer-h">What Niyam found</h2>
      <p className="answer-sub">In the full history of <code title={rb.subject}>{short(rb.subject)}</code> on {rb.network === 'base' ? 'Base' : 'Base Sepolia'}.</p>
      {!rb.blocked.length && !rb.stats.transfers && !rb.stats.calls && !rb.stats.approvals ? (
        <p className="notice" data-empty="no-history"><strong>No transactions found for this address on {rb.network === 'base' ? 'Base' : 'Base Sepolia'}.</strong> Check the address and the network, or try an example above.</p>
      ) : !rb.blocked.length && !rb.payees.length && rb.risks.length ? (
        <p className="notice" data-empty="token-only"><strong>Only token activity: no ETH payments to learn rules from.</strong> Niyam enforces ETH only; the token risks are below. Or try an example above.</p>
      ) : null}
      {rb.blocked.length ? <p className="error-box" role="alert"><strong>History incomplete:</strong> no rules can be written from it. Details are in the full rulebook below.</p> : null}
      <RulebookDiagram rb={rb} />
      {rb.risks.length ? <p className="answer-risk"><b>⚠ {rb.risks.length}</b> token {rb.risks.length === 1 ? 'risk' : 'risks'} to handle yourself: the guard does not enforce token recipients or approvals.</p> : null}
      <PayeeChart rb={rb} />
      {shown.length ? <div className="answer-pair"><LookalikeCards hazards={shown} payees={rb.payees} explorer={explorer} /></div> : null}
    </section>
  );
}
