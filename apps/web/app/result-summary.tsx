import type { Hazard, Rulebook } from '@niyam/author';
import { LookalikeCards } from './rulebook-view';
import { RulebookDiagram, PayeeChart } from './rulebook-diagram';

/** The planted look-alike pairs: the one thing a first-time reader should see, shown in the summary. */
export const plantedOf = (rb: Rulebook): Hazard[] => rb.hazards.filter((z) => z.verdict === 'planted').slice(0, 2);

/** The four numbers of the answer, all counted from this scan. */
export function answerTiles(rb: Rulebook) {
  return [
    { n: rb.payees.filter((p) => p.included).length, label: 'payees allowed', kind: 'ok' },
    { n: rb.targets.filter((t) => t.included).length, label: 'apps need your tick', kind: 'tick' },
    { n: rb.hazards.filter((z) => z.verdict === 'planted').length, label: 'look-alikes refused', kind: 'bad' },
    { n: rb.risks.length, label: 'token risks', kind: 'warn' },
  ] as const;
}

/**
 * The answer first: four numbers, where money can go, who was paid, and any planted look-alike. The full rulebook
 * follows, folded, for anyone who wants to check it.
 */
export function ResultSummary({ rb, explorer }: { rb: Rulebook; explorer: string }) {
  const shown = plantedOf(rb);
  return (
    <section className="answer" aria-label="What Niyam found" data-answer="">
      {rb.blocked.length ? <p className="error-box" role="alert"><strong>History incomplete:</strong> no rules can be written from it. Details are in the full rulebook below.</p> : null}
      <ul className="tiles" data-tiles="">
        {answerTiles(rb).map((t) => (
          <li key={t.label} className={`tile t-${t.kind}`}><strong>{t.n}</strong><span>{t.label}</span></li>
        ))}
      </ul>
      {shown.length ? (
        <div className="answer-pair">
          <h2>Planted look-alike found</h2>
          <p className="lead">Same start, same end. Never paid. Never proposed.</p>
          <LookalikeCards hazards={shown} payees={rb.payees} explorer={explorer} />
        </div>
      ) : null}
      <h2>Where your money can go</h2>
      <RulebookDiagram rb={rb} />
      {rb.risks.length ? <p className="answer-risk">⚠ Token approvals and transfers are not enforced by the account: handle them yourself.</p> : null}
      <PayeeChartSection rb={rb} />
    </section>
  );
}

/** "Who you paid", only when there is a chart to show (two or more addresses). */
function PayeeChartSection({ rb }: { rb: Rulebook }) {
  const chart = PayeeChart({ rb });
  return chart ? <><h2>Who you paid</h2>{chart}</> : null;
}
