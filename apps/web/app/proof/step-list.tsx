'use client';

import { useEffect, useState } from 'react';
import type { ProofGroup, ProofRow } from '../proof-data';
import { shorten } from '../format';
import { outcome } from './diagrams';

const TABS = [['all', 'All'], ['allowed', 'Allowed'], ['refused', 'Refused'], ['rules', 'Rule changes'], ['recovery', 'Recovery'], ['setup', 'Setup']] as const;
type Tab = (typeof TABS)[number][0];

const refusedRow = (r: ProofRow) => /^reverted/.test(r.actual);
function inTab(t: Tab, g: ProofGroup, r: ProofRow): boolean {
  if (t === 'all') return true;
  if (t === 'refused') return refusedRow(r);
  if (t === 'allowed') return (g.id === 'allowed' || g.id === 'cancel') && !refusedRow(r);
  if (t === 'rules') return g.id === 'rules';
  if (t === 'recovery') return g.id === 'guardian';
  return g.id === 'other';
}

type Tone = 'ok' | 'refused' | 'info';
/** What the step tried, in a few plain words. */
function subject(g: ProofGroup, r: ProofRow): string {
  const w = r.what;
  if (g.id === 'other') return shorten(w.split(/[:(—]/)[0]!.trim());
  if (/Read back/.test(w)) return 'Read back the payee list';
  if (g.id === 'cancel') return /^Cancel/.test(w) ? 'Cancel before release' : 'Time-locked Vault payment';
  if (g.id === 'guardian') return 'Guardian tries to pay';
  if (g.id === 'rules') return /\+/.test(r.who) ? 'Two-key rule change' : 'One-key rule change';
  if (/Re-execute/.test(w)) return 'Replay of a paid record';
  if (/Skip governance/.test(w)) return 'Rule change, skipping governance';
  if (/handler retargeted/.test(w)) return 'Payment through a config handler';
  if (/look-alike/.test(w)) return 'Look-alike payment';
  return 'Payment to a listed payee';
}
/** The plain-English result line, and its tone. */
function result(g: ProofGroup, r: ProofRow): { line: string; tone: Tone } {
  const o = outcome(r.actual);
  const head = subject(g, r);
  if (r.actual.startsWith('not run')) return { line: `${head}: not run, by design`, tone: 'info' };
  if (refusedRow(r)) {
    const sig = /SignerNotAuthorized|InvalidSignature$/.test(o) ? 'signature: not the owner’s'
      : o === 'InvalidSignatureLength' ? 'signature: none'
      : /OWNER signs/.test(r.who) ? 'owner’s signature: valid'
      : `sent by: ${r.who.split(/[ ,]/)[0]!.toLowerCase()}`;
    return { line: `${head}: refused · money moved: 0 · ${sig}`, tone: 'refused' };
  }
  if (o === 'CANCELLED') return { line: `${head}: cancelled · money moved: 0`, tone: 'ok' };
  if (o === 'PENDING') return { line: `${head}: requested, one-day wait started`, tone: 'ok' };
  if (/record FAILED/.test(r.actual)) return { line: `${head}: record failed (payee contract rejects ETH) · money moved: 0`, tone: 'info' };
  const m = r.actual.match(/payee \+([0-9.]+) (ETH|wei)/);
  const paid = m ? `${m[2] === 'wei' ? Number(m[1]) / 1e18 : m[1]} ETH` : null;
  if (g.id === 'allowed') return { line: `${head}: allowed${paid ? ` · payee +${paid}` : ''}`, tone: 'ok' };
  return { line: `${head}: ${o === 'recorded' ? 'done' : o}`, tone: g.id === 'other' ? 'info' : 'ok' };
}

export function StepList({ groups }: { groups: ProofGroup[] }) {
  const [tab, setTab] = useState<Tab>('all');
  // a link to /proof#step-… or /proof#<group> must land on its card: show every step then
  useEffect(() => { if (location.hash) setTab('all'); }, []);
  const count = (t: Tab) => groups.reduce((n, g) => n + g.rows.filter((r) => inTab(t, g, r)).length, 0);
  return (
    <>
      <div className="step-tabs" role="tablist" aria-label="Filter steps">
        {TABS.map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
            {label} <span>{count(k)}</span>
          </button>
        ))}
      </div>
      <div className="step-groups">
        {groups.map((g) => {
          const rows = g.rows.filter((r) => inTab(tab, g, r));
          return (
            <div key={g.id} id={g.id} className="step-group" role="group" aria-labelledby={`${g.id}-h`} hidden={!rows.length}>
              <div className="step-group-head">
                <h3 id={`${g.id}-h`}>{g.title} <span className="step-count">{rows.length}</span></h3>
                <p>{g.note}</p>
              </div>
              <ul className="step-cards">
                {rows.map((r) => {
                  const res = result(g, r);
                  return (
                    <li key={r.id} id={`step-${r.id}`} data-proof-row={r.id} className={`step-card is-${res.tone}`}>
                      <p className="sc-line"><i aria-hidden />{res.line}</p>
                      <p className="sc-meta">
                        <code>{r.id}</code>
                        {r.link ? <a href={r.link} target="_blank" rel="noreferrer">Basescan ↗</a> : <span className="muted">no transaction</span>}
                      </p>
                      <details>
                        <summary>Technical details</summary>
                        <dl>
                          <dt>Tried</dt><dd>{shorten(r.what)}</dd>
                          <dt>Who</dt><dd>{shorten(r.who)}</dd>
                          <dt>Expected</dt><dd>{shorten(r.expected)}</dd>
                          <dt>Result</dt><dd><code>{shorten(r.actual)}</code></dd>
                          <dt>Error</dt><dd><code>{refusedRow(r) ? outcome(r.actual) : '—'}</code></dd>
                        </dl>
                      </details>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
    </>
  );
}
