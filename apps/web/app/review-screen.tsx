'use client';

import { useEffect, useMemo, useState } from 'react';
import type { Hazard, Rule, Rulebook } from '@niyam/author';
import {
  encodeRulebook, reviewBatches, EncodeRefused, NOT_GRANTED_LINE, TARGET_CAVEAT, signatureOf,
  type Encoded, type Review, type ReviewItem, type Profile,
} from '@niyam/encoder';
import { AddrDiff, closest } from './addr-diff';
import { CopyAddr } from './copy-addr';
import { kept, clean, short } from './format';
import { appsLine } from './counts';

const day = (s: number) => (s ? new Date(s * 1000).toISOString().slice(0, 10) : '—');
const lc = (s: string) => s.toLowerCase();
const VERDICT: Record<Hazard['verdict'], string> = {
  planted: 'a look-alike was planted in your history; you never signed anything to it',
  'paid-both': 'you signed payments to both addresses: you may have paid a look-alike',
  unclear: 'look-alike pair: check both addresses before ticking',
};

/** Look-alike partners of each address in the rulebook, for highlighting. */
type Partners = Map<string, string[]>;
function partnersOf(rb: Rulebook): Partners {
  const m: Partners = new Map();
  for (const z of rb.hazards) {
    for (const [x, y] of [[z.a, z.b], [z.b, z.a]] as const) (m.get(lc(x)) ?? m.set(lc(x), []).get(lc(x))!).push(y);
  }
  return m;
}

/**
 * A full address (this screen only: it is where the owner checks what they sign). If it has a look-alike in the
 * history, the same rule as the look-alike cards: matching start and end highlighted, differing middle dimmed.
 */
export function FullAddr({ a, partners, explorer }: { a: string; partners: Partners; explorer?: string }) {
  const code = <code className="full-addr"><AddrDiff a={a} other={closest(a, partners.get(lc(a)) ?? [])} /></code>;
  return explorer ? <><a href={`${explorer}/address/${a}`} target="_blank" rel="noreferrer">{code}</a> <CopyAddr a={a} /></> : code;
}
function Text({ s, partners }: { s: string; partners: Partners }) {
  const parts = clean(s).split(/(0x[0-9a-fA-F]{40})(?![0-9a-fA-F])/g);
  return <>{parts.map((p, i) => (i % 2 ? <FullAddr key={i} a={p} partners={partners} /> : p))}</>;
}

export interface ReviewChoice { vault?: Encoded; spend?: Encoded; vaultReview?: Review; spendReview?: Review; offerable: boolean }

export function ReviewScreen({ rb, explorer, initialTicked = [], initialVaultPayees, onChange, remember, layout = 'page' }: {
  rb: Rulebook; explorer: string; initialTicked?: string[]; initialVaultPayees?: string[]; onChange?: (c: ReviewChoice) => void;
  /** 'provision': the same choices and batches as two account cards, each batch folded under "what the owner signs". */
  layout?: 'page' | 'provision';
  /** Keep the ticks across a reload in this tab, under this key: they decide what is signed. */
  remember?: string;
}) {
  const [ticked, setTicked] = useState<string[]>(initialTicked);
  const proposed = rb.payees.filter((p) => p.included);
  // The Vault's set is narrow by default: the most-paid proposed payee only.
  const [vaultPayees, setVaultPayees] = useState<string[]>(initialVaultPayees ?? (proposed[0] ? [proposed[0].id] : []));
  // restored after mount (the server render has the defaults), then saved on every change; only ids this rulebook has
  const [restored, setRestored] = useState(!remember);
  useEffect(() => {
    if (!remember) return;
    const s = kept.get<{ ticked: string[]; vaultPayees: string[] }>(`review:${remember}`);
    const known = new Set([...rb.payees, ...rb.targets].map((r) => r.id));
    if (s) { setTicked(s.ticked.filter((id) => known.has(id))); setVaultPayees(s.vaultPayees.filter((id) => known.has(id))); }
    setRestored(true);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (remember && restored) kept.set(`review:${remember}`, { ticked, vaultPayees }); }, [remember, restored, ticked, vaultPayees]);
  const partners = useMemo(() => partnersOf(rb), [rb]);
  const build = (profile: Profile) => {
    try {
      const enc = encodeRulebook(rb, profile === 'vault' ? { profile, ticked: ticked.filter((id) => id.startsWith('payee:')), vaultPayees } : { profile, ticked });
      return { enc, review: reviewBatches(enc, rb) };
    } catch (e) {
      return { error: e instanceof EncodeRefused ? e.message : `Could not encode: ${(e as Error).message}` };
    }
  };
  const vault = useMemo(() => build('vault'), [rb, ticked, vaultPayees]); // eslint-disable-line react-hooks/exhaustive-deps
  const spend = useMemo(() => build('spend'), [rb, ticked]); // eslint-disable-line react-hooks/exhaustive-deps
  const choice: ReviewChoice = {
    vault: vault.enc, spend: spend.enc, vaultReview: vault.review, spendReview: spend.review,
    offerable: !!vault.review?.offerable && !!spend.review?.offerable && !vault.error && !spend.error,
  };
  useEffect(() => { onChange?.(choice); }, [vault, spend]); // eslint-disable-line react-hooks/exhaustive-deps

  const rules = new Map([...rb.payees, ...rb.targets].map((r) => [r.id, r]));
  const weakPayees = rb.payees.filter((r) => !r.included);
  const payeePool = rb.payees.filter((p) => p.included || ticked.includes(p.id));
  const toggle = (id: string) => setTicked((t) => (t.includes(id) ? t.filter((x) => x !== id) : [...t, id]));
  const toggleVault = (id: string) => setVaultPayees((t) => (t.includes(id) ? t.filter((x) => x !== id) : [...t, id]));

  if (layout === 'provision') {
    // Planted look-alikes that neither account's batch lists (checked against what was encoded, not assumed).
    const listed = new Set([...(vault.enc?.approved ?? []), ...(spend.enc?.approved ?? [])].map(lc));
    const refused = rb.hazards.filter((z) => z.verdict === 'planted' && z.poison && !listed.has(lc(`payee:${z.poison}`)));
    const legend = (
      <p className="muted small">
        Addresses are shown in full: compare every character. Where an address has a look-alike in your history, the matching
        start and end are <mark className="same">highlighted</mark> and the middle, where they differ, is <span className="differ">dimmed</span>.
        Submit every guard batch before any role batch.
      </p>
    );
    return (
      <div className="prov-review" data-prov-review="">
        <p className="muted small">
          The <strong>owner signs</strong> each account&apos;s batches and that account&apos;s <strong>broadcaster submits</strong> them; Niyam holds
          neither key. Rule changes need both keys and take effect immediately, with no waiting period.
        </p>
        <div className="acct-pair">
          <section className="acct-box vault" aria-labelledby="rv-vault">
            <h3 id="rv-vault">Vault <span className="acct-role">every payment waits one day; rule changes need two keys</span></h3>
            <h4>Payees the Vault may pay <span className="muted small">· keep it narrow: the Vault holds the bulk</span></h4>
            {payeePool.length ? (
              <ul className="weak">{payeePool.map((p) => (
                <li key={p.id}><label><input type="checkbox" checked={vaultPayees.includes(p.id)} onChange={() => toggleVault(p.id)} /> <FullAddr a={p.subject} partners={partners} explorer={explorer} /> — paid {p.evidence.occurrences}×</label></li>
              ))}</ul>
            ) : <p className="muted">No payee is proposed or ticked.</p>}
            {vault.error ? <Refused msg={vault.error} /> : (
              <details className="signs" data-signs="vault">
                <summary>Show exactly what the owner signs</summary>
                {legend}
                <BatchDiff review={vault.review!} rules={rules} explorer={explorer} partners={partners} />
              </details>
            )}
          </section>

          <section className="acct-box spend" aria-labelledby="rv-spend">
            <h3 id="rv-spend">Spend <span className="acct-role">no wait, listed payees only, no on-chain cap</span></h3>
            <h4>Payees the Spend account may pay</h4>
            {proposed.length ? (
              <ul className="weak">{proposed.map((p) => (
                <li key={p.id}><FullAddr a={p.subject} partners={partners} explorer={explorer} /> — paid {p.evidence.occurrences}×</li>
              ))}</ul>
            ) : <p className="muted">No payee is proposed.</p>}
            {weakPayees.length ? (
              <>
                <h4>Weak payees — not in any batch unless you tick them</h4>
                <ul className="weak">{weakPayees.map((r) => (
                  <li key={r.id}>
                    <label><input type="checkbox" checked={ticked.includes(r.id)} onChange={() => toggle(r.id)} /> <FullAddr a={r.subject} partners={partners} explorer={explorer} /> — {r.evidence.occurrences}×, last {day(r.evidence.lastSeen)}</label>
                    <div className="muted small"><Text s={r.reasons.join(' ')} partners={partners} /></div>
                    <HazardNotes hazards={rb.hazards.filter((z) => lc(z.a) === lc(r.subject) || lc(z.b) === lc(r.subject))} self={r.subject} explorer={explorer} partners={partners} />
                  </li>))}
                </ul>
              </>
            ) : null}
            {rb.targets.length ? (
              <details className="apps-fold" data-apps-fold="">
              <summary>Apps (optional) · {appsLine(rb)}</summary>
              <p className="muted small">Never in a batch unless you tick them.</p>
              <ul className="weak">{rb.targets.map((r) => (
                <li key={r.id}>
                  <label><input type="checkbox" checked={ticked.includes(r.id)} onChange={() => toggle(r.id)} /> <FullAddr a={r.subject} partners={partners} explorer={explorer} /> · <code>{r.selector}</code>{signatureOf(r.selector!) ? ` ${signatureOf(r.selector!)!.split('(')[0]}` : ' (signature unknown: not encodable)'} — {r.evidence.occurrences}× {r.included ? '' : '(weak)'}</label>
                  {ticked.includes(r.id) ? <p className="warn small target-caveat">{TARGET_CAVEAT}</p> : null}
                </li>))}
              </ul>
              </details>
            ) : <p className="muted small apps-none">Apps: none in this history.</p>}
            {spend.enc?.notEncodable.length ? (
              <>
                <h4>Ticked but not encodable — left out of every batch</h4>
                <ul className="muted small">{spend.enc.notEncodable.map((n) => {
                  const r = rules.get(n.ruleId);
                  return <li key={n.ruleId}>{r ? <><FullAddr a={r.subject} partners={partners} explorer={explorer} />{r.selector ? <> · <code>{r.selector}</code></> : null} — </> : null}{n.reason}</li>;
                })}</ul>
              </>
            ) : null}
            {spend.error ? <Refused msg={spend.error} /> : (
              <details className="signs" data-signs="spend">
                <summary>Show exactly what the owner signs</summary>
                {legend}
                <BatchDiff review={spend.review!} rules={rules} explorer={explorer} partners={partners} />
              </details>
            )}
          </section>
        </div>

        {refused.length ? (
          <ul className="refused-box" aria-label="Look-alikes">{refused.map((z) => (
            <li key={z.poison} data-refused-lookalike="">
              <span>Look-alike <code title={z.poison}>{short(z.poison!)}</code> — <span className="refused-tag">refused, not in any batch</span></span>
              <details><summary>Full address</summary><FullAddr a={z.poison!} partners={partners} explorer={explorer} /></details>
            </li>
          ))}</ul>
        ) : null}

        <ul className="advisory-list muted small" aria-label="Advisory notes">
          {rb.advisory.map((a) => (
            <li key={a.id}>{a.kind === 'cap'
              ? <>Payment-size flag at {a.evidence.totalValue ? `${(Number(BigInt(a.evidence.totalValue)) / 1e18).toFixed(6)} ETH` : '—'}: advisory only. <strong>Not enforced on-chain</strong>; neither account has a cap.</>
              : <>Vault time lock: payments wait one day (set at mint, not by these batches).</>}</li>
          ))}
          {rb.revokes.length ? <li>{rb.revokes.length} token allowance(s) proposed for revocation: revoke them from your own wallet. Not in any batch.</li> : null}
        </ul>
      </div>
    );
  }

  return (
    <section className="review" aria-labelledby="review-h">
      <h2 id="review-h">Review: what the owner would sign</h2>
      <p className="muted small">
        Each account gets a guard config batch and a role config batch. The <strong>owner signs</strong> each one and that
        account&apos;s <strong>broadcaster submits</strong> it (the Vault&apos;s from a second device or a second person); Niyam holds
        neither key. Submit every guard batch before any role batch. Rule changes take effect immediately, with no waiting period.
        Addresses are shown in full here: compare every character. Where an address has a look-alike in your history, the
        matching start and end are <mark className="same">highlighted</mark> and the middle, where they differ, is <span className="differ">dimmed</span>.
      </p>

      <h3>Vault — payees only, every payment waits one day</h3>
      <p className="muted small">Choose which payees the Vault may pay. Keep it narrow: the Vault holds the bulk.</p>
      {payeePool.length ? (
        <ul className="weak">{payeePool.map((p) => (
          <li key={p.id}><label><input type="checkbox" checked={vaultPayees.includes(p.id)} onChange={() => toggleVault(p.id)} /> <FullAddr a={p.subject} partners={partners} explorer={explorer} /> — paid {p.evidence.occurrences}×</label></li>
        ))}</ul>
      ) : <p className="muted">No payee is proposed or ticked.</p>}
      {vault.error ? <Refused msg={vault.error} /> : <BatchDiff review={vault.review!} rules={rules} explorer={explorer} partners={partners} />}

      <h3>Spend — the fast path, holds a float</h3>
      {spend.error ? <Refused msg={spend.error} /> : <BatchDiff review={spend.review!} rules={rules} explorer={explorer} partners={partners} />}
      {spend.enc?.notEncodable.length ? (
        <div className="rb-section">
          <h4>Ticked but not encodable — left out of every batch</h4>
          <ul>{spend.enc.notEncodable.map((n) => {
            const r = rules.get(n.ruleId);
            return <li key={n.ruleId}>{r ? <><FullAddr a={r.subject} partners={partners} explorer={explorer} />{r.selector ? <> · <code>{r.selector}</code></> : null} — </> : null}{n.reason}</li>;
          })}</ul>
        </div>
      ) : null}

      <div className="rb-section">
        <h3>Weak payees — not in any batch unless you tick them</h3>
        {weakPayees.length ? (
          <ul className="weak">{weakPayees.map((r) => (
            <li key={r.id}>
              <label><input type="checkbox" checked={ticked.includes(r.id)} onChange={() => toggle(r.id)} /> <FullAddr a={r.subject} partners={partners} explorer={explorer} /> — {r.evidence.occurrences}×, last {day(r.evidence.lastSeen)}</label>
              <div className="muted small"><Text s={r.reasons.join(' ')} partners={partners} /></div>
              <HazardNotes hazards={rb.hazards.filter((z) => lc(z.a) === lc(r.subject) || lc(z.b) === lc(r.subject))} self={r.subject} explorer={explorer} partners={partners} />
            </li>))}
          </ul>
        ) : <p className="muted">None.</p>}
      </div>

      <div className="rb-section">
        <h3>Contract targets — Spend only, never in a batch unless you tick them</h3>
        {rb.targets.length ? (
          <ul className="weak">{rb.targets.map((r) => (
            <li key={r.id}>
              <label><input type="checkbox" checked={ticked.includes(r.id)} onChange={() => toggle(r.id)} /> <FullAddr a={r.subject} partners={partners} explorer={explorer} /> · <code>{r.selector}</code>{signatureOf(r.selector!) ? ` ${signatureOf(r.selector!)!.split('(')[0]}` : ' (signature unknown: not encodable)'} — {r.evidence.occurrences}× {r.included ? '' : '(weak)'}</label>
              {ticked.includes(r.id) ? <p className="warn small target-caveat">{TARGET_CAVEAT}</p> : null}
              {r.reasons.length ? <div className="muted small"><Text s={r.reasons.join(' ')} partners={partners} /></div> : null}
            </li>))}
          </ul>
        ) : <p className="muted">None.</p>}
      </div>

      <div className="rb-section">
        <h3>Advisory — never in a batch</h3>
        <ul>
          {rb.advisory.map((a) => (
            <li key={a.id}><span className="tag">advisory</span> {a.kind === 'cap'
              ? <>Payment-size flag at {a.evidence.totalValue ? `${(Number(BigInt(a.evidence.totalValue)) / 1e18).toFixed(6)} ETH` : '—'}: advisory only. <strong>Not enforced on-chain</strong>; neither account has a cap.</>
              : <>Vault time lock: payments wait one day (set at mint, not by these batches).</>}</li>
          ))}
          {rb.revokes.length ? <li><span className="tag">advisory</span> {rb.revokes.length} token allowance(s) proposed for revocation: revoke them from your own wallet. Not in any batch.</li> : null}
        </ul>
      </div>
    </section>
  );
}

function Refused({ msg }: { msg: string }) {
  return <div className="error-box" role="alert"><p><strong>No batch is offered.</strong> {msg}</p></div>;
}

/**
 * The batch diff for one account. Renders exactly the decoded batches, one line per action, and nothing when the
 * review refuses them (§8 invariant 4). Each line carries its decoded fields as data attributes: the round-trip test
 * reads them.
 */
export function BatchDiff({ review, rules, explorer, partners }: { review: Review; rules: Map<string, Rule>; explorer: string; partners: Partners }) {
  if (!review.offerable) {
    return (
      <div className="error-box" role="alert" data-review-refused="">
        <p><strong>These batches are not offered.</strong> The review could not explain every call:</p>
        <ul>{review.refusals.map((m, i) => <li key={i}><Text s={m} partners={partners} /></li>)}</ul>
      </div>
    );
  }
  if (!review.batches.length) return <p className="muted" data-review-empty="">Nothing to sign for this account yet.</p>;
  return (
    <div data-review-profile={review.profile}>
      {review.noForbiddenGrant ? <p className="not-granted"><strong>{NOT_GRANTED_LINE}</strong></p> : null}
      {review.hasTargets ? <p className="warn small">This batch allows contract calls you ticked. {TARGET_CAVEAT}</p> : null}
      {review.batches.map((b) => (
        <div key={b.id} className="batch" data-review-batch={`${review.profile}:${b.id}`}>
          <h4>{review.profile === 'vault' ? 'Vault' : 'Spend'} {b.kind === 'guard' ? 'guard config batch' : 'role config batch'}{b.parts > 1 ? ` ${b.part} of ${b.parts}` : ''}</h4>
          <p className="muted small">
            Runs <code>{b.kind === 'guard' ? 'executeGuardConfigBatch' : 'executeRoleConfigBatch'}</code> (<code>{b.executionSelector}</code>) inside the account,
            via <code>{b.handlerSelector}</code>. Inner gas {Number(b.innerGas).toLocaleString('en-US')}; transaction gas limit {Number(b.outerGas).toLocaleString('en-US')}.
          </p>
          <ol>{b.items.map((i) => <Line key={`${b.id}#${i.index}`} i={i} profile={review.profile} review={review} rules={rules} explorer={explorer} partners={partners} />)}</ol>
        </div>
      ))}
    </div>
  );
}

function Line({ i, profile, review, rules, explorer, partners }: { i: ReviewItem; profile: string; review: Review; rules: Map<string, Rule>; explorer: string; partners: Partners }) {
  const data = {
    'data-review-item': '',
    'data-profile': profile,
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
      <Text s={sentence} partners={partners} />
      {i.kind === 'whitelist' ? <> <a href={`${explorer}/address/${i.target}`} target="_blank" rel="noreferrer" className="small">explorer</a></> : null}
      <span className="muted small"> · selector <code>{i.selector}</code>{i.kind === 'grant' ? <> · {i.role} · {i.actions.join(', ')}</> : null}{i.kind === 'register' ? <> · {i.signature} · {i.actions.join(', ')}</> : null}</span>
      {r ? (
        <div className="muted small">
          Evidence: {r.evidence.occurrences}× between {day(r.evidence.firstSeen)} and {day(r.evidence.lastSeen)}
          {r.assets ? ` (${r.assets.map((a) => `${a.count}× ${a.asset === 'ETH' ? 'ETH' : a.symbol ?? 'token'}`).join(', ')})` : ''}
          {r.kind === 'target' ? ' — a contract target, ticked by you' : r.included ? '' : ' — weak rule, ticked by you'}.
        </div>
      ) : null}
      {r?.kind === 'target' ? <p className="warn small target-caveat">{TARGET_CAVEAT}</p> : null}
      {i.kind === 'whitelist' ? <HazardNotes hazards={review.hazardsFor[lc(i.target)] ?? []} self={i.target} explorer={explorer} partners={partners} /> : null}
    </li>
  );
}

function HazardNotes({ hazards, self, explorer, partners }: { hazards: Hazard[]; self: string; explorer: string; partners: Partners }) {
  if (!hazards.length) return null;
  return (
    <ul className="hazard-notes">{hazards.map((z) => {
      const other = lc(z.a) === lc(self) ? z.b : z.a;
      return (
        <li key={other} className={z.verdict === 'planted' ? 'planted' : 'warn'}>
          Look-alike <FullAddr a={other} partners={partners} explorer={explorer} /> ({z.severity}, {z.sharedPrefix} leading + {z.sharedSuffix} trailing characters shared): {VERDICT[z.verdict]}.
          {z.verdict === 'planted' && z.poison && lc(z.poison) === lc(other) ? <> First seen {day(z.signed[other]?.firstSeen ?? 0)}. It is not in any batch.</> : null}
        </li>
      );
    })}</ul>
  );
}
