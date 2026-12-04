'use client';

import { useMemo, useState } from 'react';
import type { Hazard, Rule, Rulebook } from '@niyam/author';
import {
  encodeRulebook, reviewBatches, EncodeRefused, NOT_GRANTED_LINE, TARGET_CAVEAT, NIYAM_PAY_SELECTOR, signatureOf,
  type Encoded, type Review, type ReviewItem,
} from '@niyam/encoder';

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const day = (s: number) => (s ? new Date(s * 1000).toISOString().slice(0, 10) : '—');
const lc = (s: string) => s.toLowerCase();
const VERDICT: Record<Hazard['verdict'], string> = {
  planted: 'a look-alike was planted in your history; you never signed anything to it',
  'paid-both': 'you signed payments to both addresses: you may have paid a look-alike',
  unclear: 'look-alike pair: check both addresses before ticking',
};

function Addr({ a, explorer, full }: { a: string; explorer: string; full: boolean }) {
  return <a href={`${explorer}/address/${a}`} target="_blank" rel="noreferrer" title={a}><code>{full ? a : short(a)}</code></a>;
}
/** Addresses inside a sentence: full or truncated, the full form always in the hover title. */
function Text({ s, full }: { s: string; full: boolean }) {
  const parts = s.split(/(0x[0-9a-fA-F]{40})(?![0-9a-fA-F])/g);
  return <>{parts.map((p, i) => (i % 2 ? <code key={i} title={p}>{full ? p : short(p)}</code> : p))}</>;
}

export function ReviewScreen({ rb, explorer, initialTicked = [] }: { rb: Rulebook; explorer: string; initialTicked?: string[] }) {
  const [ticked, setTicked] = useState<string[]>(initialTicked);
  const [full, setFull] = useState(false);
  const result = useMemo((): { enc?: Encoded; review?: Review; error?: string } => {
    try {
      const enc = encodeRulebook(rb, { ticked });
      return { enc, review: reviewBatches(enc, rb) };
    } catch (e) {
      return { error: e instanceof EncodeRefused ? e.message : `Could not encode: ${(e as Error).message}` };
    }
  }, [rb, ticked]);
  const rules = new Map([...rb.payees, ...rb.targets].map((r) => [r.id, r]));
  const weak = [...rb.payees, ...rb.targets].filter((r) => !r.included);
  const toggle = (id: string) => setTicked((t) => (t.includes(id) ? t.filter((x) => x !== id) : [...t, id]));

  return (
    <section className="review" aria-labelledby="review-h">
      <h2 id="review-h">Review: what the owner would sign</h2>
      <p className="muted small">
        Two kinds of config batch. The <strong>owner signs</strong> each one and the account&apos;s <strong>broadcaster submits</strong> it;
        Niyam holds neither key. Submit every guard batch before any role batch. Both take effect immediately: there is no
        waiting period for rule changes, so neither key should work alone. Signing is not part of this page.
      </p>
      <label className="small"><input type="checkbox" checked={full} onChange={(e) => setFull(e.target.checked)} /> Show full addresses (compare every character before signing: a look-alike matches the shortened form)</label>

      {result.error ? <div className="error-box" role="alert"><p><strong>No batch is offered.</strong> {result.error}</p></div>
        : <BatchDiff review={result.review!} rules={rules} explorer={explorer} full={full} />}

      {result.enc?.notEncodable.length ? (
        <div className="rb-section">
          <h3>Approved but not encodable — left out of every batch</h3>
          <ul>{result.enc.notEncodable.map((n) => {
            const r = rules.get(n.ruleId);
            return <li key={n.ruleId}>{r ? <><Addr a={r.subject} explorer={explorer} full={full} />{r.selector ? <> · <code>{r.selector}</code></> : null} — </> : null}{n.reason}</li>;
          })}</ul>
        </div>
      ) : null}

      <div className="rb-section">
        <h3>Weak rules — not in any batch unless you tick them</h3>
        {weak.length ? (
          <ul className="weak">{weak.map((r) => (
            <li key={r.id}>
              <label>
                <input type="checkbox" checked={ticked.includes(r.id)} onChange={() => toggle(r.id)} />{' '}
                {r.kind === 'payee' ? 'Payee' : 'Target'} <Addr a={r.subject} explorer={explorer} full={full} />
                {r.selector ? <> · <code>{r.selector}</code>{signatureOf(r.selector) ? ` ${signatureOf(r.selector)!.split('(')[0]}` : ''}</> : null}
                {' '}— {r.evidence.occurrences}×, last {day(r.evidence.lastSeen)}
              </label>
              <div className="muted small"><Text s={r.reasons.join(' ')} full={full} /></div>
              <HazardNotes hazards={rb.hazards.filter((z) => lc(z.a) === lc(r.subject) || lc(z.b) === lc(r.subject))} self={r.subject} explorer={explorer} full={full} />
            </li>))}
          </ul>
        ) : <p className="muted">None.</p>}
      </div>

      <div className="rb-section">
        <h3>Advisory — never in a batch</h3>
        <ul>
          {rb.advisory.map((a) => (
            <li key={a.id}><span className="tag">advisory</span> {a.kind === 'cap'
              ? <>Payment-size flag at {a.evidence.totalValue ? `${(Number(BigInt(a.evidence.totalValue)) / 1e18).toFixed(6)} ETH` : '—'}: the watcher warns above it. <strong>Not enforced on-chain</strong>; the account has no cap.</>
              : <>Vault time lock: payments wait one day (set at mint, not by these batches).</>}</li>
          ))}
          {rb.revokes.length ? <li><span className="tag">advisory</span> {rb.revokes.length} token allowance(s) proposed for revocation: revoke them from your own wallet. Not in any batch.</li> : null}
        </ul>
      </div>
    </section>
  );
}

/**
 * The batch diff. Renders exactly the decoded batches, one line per action, and nothing when the review refuses
 * them (§8 invariant 4). Each line carries its decoded fields as data attributes: the round-trip test reads them.
 */
export function BatchDiff({ review, rules, explorer, full }: { review: Review; rules: Map<string, Rule>; explorer: string; full: boolean }) {
  if (!review.offerable) {
    return (
      <div className="error-box" role="alert" data-review-refused="">
        <p><strong>These batches are not offered.</strong> The review could not explain every call:</p>
        <ul>{review.refusals.map((m, i) => <li key={i}><Text s={m} full={full} /></li>)}</ul>
      </div>
    );
  }
  if (!review.batches.length) return <p className="muted" data-review-empty="">Nothing to sign: no rule is approved. Tick a weak rule below to add it.</p>;
  return (
    <>
      {review.noForbiddenGrant ? <p className="not-granted"><strong>{NOT_GRANTED_LINE}</strong></p> : null}
      {review.batches.some((b) => b.items.some((i) => i.kind === 'whitelist' && i.selector !== lc(NIYAM_PAY_SELECTOR)))
        ? <p className="warn small">Contract calls are allowed below. {TARGET_CAVEAT}</p> : null}
      {review.batches.map((b) => (
        <div key={b.id} className="batch" data-review-batch={b.id}>
          <h3>{b.kind === 'guard' ? 'Guard config batch' : 'Role config batch'}{b.parts > 1 ? ` ${b.part} of ${b.parts}` : ''}</h3>
          <p className="muted small">
            Runs <code>{b.kind === 'guard' ? 'executeGuardConfigBatch' : 'executeRoleConfigBatch'}</code> (<code>{b.executionSelector}</code>) inside the account,
            via <code>{b.handlerSelector}</code>. Inner gas {Number(b.innerGas).toLocaleString()}; transaction gas limit {Number(b.outerGas).toLocaleString()}.
          </p>
          <ol>{b.items.map((i) => <Line key={`${b.id}#${i.index}`} i={i} review={review} rules={rules} explorer={explorer} full={full} />)}</ol>
        </div>
      ))}
    </>
  );
}

function Line({ i, review, rules, explorer, full }: { i: ReviewItem; review: Review; rules: Map<string, Rule>; explorer: string; full: boolean }) {
  const data = {
    'data-review-item': '',
    'data-batch': i.batch,
    'data-index': String(i.index),
    'data-kind': i.kind,
    'data-selector': i.selector,
    ...(i.kind === 'whitelist' ? { 'data-target': lc(i.target) } : {}),
    ...(i.kind === 'grant' ? { 'data-role': i.role, 'data-actions': i.actions.join(',') } : {}),
    ...(i.kind === 'register' ? { 'data-signature': i.signature, 'data-actions': i.actions.join(',') } : {}),
  };
  const sentence = review.sentences[`${i.batch}#${i.index}`] ?? '';
  const r = i.kind === 'whitelist' ? rules.get(i.ruleId) : undefined;
  return (
    <li {...data}>
      <Text s={sentence} full={full} />
      {i.kind === 'whitelist' ? <> <a href={`${explorer}/address/${i.target}`} target="_blank" rel="noreferrer" className="small">explorer</a></> : null}
      <span className="muted small"> · selector <code>{i.selector}</code>{i.kind === 'grant' ? <> · {i.role} · {i.actions.join(', ')}</> : null}{i.kind === 'register' ? <> · {i.signature}</> : null}</span>
      {r ? (
        <div className="muted small">
          Evidence: {r.evidence.occurrences}× between {day(r.evidence.firstSeen)} and {day(r.evidence.lastSeen)}
          {r.assets ? ` (${r.assets.map((a) => `${a.count}× ${a.asset === 'ETH' ? 'ETH' : a.symbol ?? 'token'}`).join(', ')})` : ''}
          {r.included ? '' : ' — weak rule, ticked by you'}.
        </div>
      ) : null}
      {i.kind === 'whitelist' ? <HazardNotes hazards={review.hazardsFor[lc(i.target)] ?? []} self={i.target} explorer={explorer} full={full} /> : null}
    </li>
  );
}

function HazardNotes({ hazards, self, explorer, full }: { hazards: Hazard[]; self: string; explorer: string; full: boolean }) {
  if (!hazards.length) return null;
  return (
    <ul className="hazard-notes">{hazards.map((z) => {
      const other = lc(z.a) === lc(self) ? z.b : z.a;
      return (
        <li key={other} className={z.verdict === 'planted' ? 'planted' : 'warn'}>
          Look-alike <Addr a={other} explorer={explorer} full={full} /> ({z.severity}, {z.sharedPrefix} leading + {z.sharedSuffix} trailing characters shared): {VERDICT[z.verdict]}.
          {z.verdict === 'planted' && z.poison && lc(z.poison) === lc(other) ? <> First seen {day(z.signed[other]?.firstSeen ?? 0)}. It is not in any batch.</> : null}
        </li>
      );
    })}</ul>
  );
}
