'use client';

import { Fragment } from 'react';
import type { Hazard, Risk, Rule, Rulebook } from '@niyam/author';

/** Same rule as mostlyTokens in @niyam/author (kept here so no server code enters the client bundle). */
const mostlyTokens = (r: Rule) => { const e = r.assets?.find((a) => a.asset === 'ETH')?.count ?? 0; return r.evidence.occurrences - e > e; };

const SELECTOR_NAMES: Record<string, string> = {
  '0x3593564c': 'execute (Uniswap Universal Router)',
  '0x24856bc3': 'execute (Uniswap Universal Router)',
  '0x5ae401dc': 'multicall',
  '0xac9650d8': 'multicall',
  '0x7ff36ab5': 'swapExactETHForTokens',
  '0x38ed1739': 'swapExactTokensForTokens',
  '0x414bf389': 'exactInputSingle',
  '0xd0e30db0': 'deposit (WETH)',
  '0x2e1a7d4d': 'withdraw (WETH)',
};

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
/** Full addresses never appear on the page: every 40-hex address inside generated text is shortened. */
const shorten = (text: string) => text.replace(/0x[0-9a-fA-F]{40}(?![0-9a-fA-F])/g, short);
const day = (s: number) => (s ? new Date(s * 1000).toISOString().slice(0, 10) : '—');
function units(v: string | undefined, decimals = 18, max = 6): string {
  if (!v) return '0';
  const b = BigInt(v), d = 10n ** BigInt(decimals);
  const whole = b / d, frac = (b % d).toString().padStart(decimals, '0').slice(0, max).replace(/0+$/, '');
  return `${whole.toLocaleString('en-US')}${frac ? `.${frac}` : ''}`;
}
const eth = (v?: string) => `${units(v)} ETH`;

function Addr({ a, explorer, label }: { a: string; explorer: string; label?: string }) {
  return <a href={`${explorer}/address/${a}`} target="_blank" rel="noreferrer" title={a}><code>{short(a)}</code>{label ? <span className="tag">{label}</span> : null}</a>;
}
function Txs({ hashes, explorer }: { hashes: string[]; explorer: string }) {
  return <span className="txs">{hashes.filter((h) => !h.startsWith('0xdead')).map((h) => <a key={h} href={`${explorer}/tx/${h}`} target="_blank" rel="noreferrer"><code>{h.slice(0, 8)}</code></a>)}</span>;
}

export function RulebookView({ rb, explorer, cache }: { rb: Rulebook; explorer: string; cache?: { hit: boolean; coveredBlock: number; checkedBlock: number } }) {
  const labelOf = new Map(rb.counterparties.map((c) => [c.address.toLowerCase(), c.label]));
  const lab = (a: string) => { const l = labelOf.get(a.toLowerCase()); return l && l !== 'unknown' ? l : undefined; };
  const included = rb.payees.filter((p) => p.included).length;
  const approvals = rb.risks.filter((r) => r.kind === 'approval');
  const otherRisks = rb.risks.filter((r) => r.kind !== 'approval');

  return (
    <div className="result" aria-live="polite">
      <h2>Rulebook for <Addr a={rb.subject} explorer={explorer} /> on {rb.network === 'base' ? 'Base' : 'Base Sepolia'}</h2>

      {rb.alerts?.length ? (
        <div className="error-box alert-loud" role="alert">
          {rb.alerts.map((a, i) => <p key={i}><strong>{shorten(a)}</strong></p>)}
        </div>
      ) : null}

      <section className="coverage">
        <p>
          <strong>Coverage:</strong> blocks 0–{rb.coverage.toBlock.toLocaleString()} ({rb.stats.transfers.toLocaleString()} transfers, {rb.stats.calls.toLocaleString()} contract calls, {rb.stats.approvals} live approvals).
          {cache?.hit ? <> Served from cache: no activity between block {cache.coveredBlock.toLocaleString()} and {cache.checkedBlock.toLocaleString()}.</> : null}
        </p>
        {rb.blocked.length ? (
          <div className="error-box" role="alert">
            {rb.blocked.map((b, i) => <p key={i}><strong>{shorten(b)}</strong></p>)}
            <ul>{rb.coverage.gaps.map((g, i) => <li key={i}>{g.source}: blocks {g.fromBlock.toLocaleString()}–{g.toBlock.toLocaleString()} — {shorten(g.reason)}</li>)}</ul>
          </div>
        ) : <p className="ok">Complete: every source covered the full range.</p>}
        <ul className="notes">{rb.coverage.notes.map((n, i) => <li key={i}>{shorten(n)}</li>)}</ul>
        <p className="muted small">{rb.model.note}</p>
      </section>

      <Section title="Payees" sub={`EOAs the subject paid two or more times. Enforced on-chain for ETH only, through niyamPay(). ${included} proposed; ${rb.payees.length - included} held back; ${rb.stats.paidOnce} paid once (never proposed).`}>
        <RuleTable rules={rb.payees} explorer={explorer} lab={lab} cols={['Payee', 'Paid', 'ETH total', 'First – last']}
          cell={(r) => [<Addr key="a" a={r.subject} explorer={explorer} label={lab(r.subject)} />, <Assets key="p" r={r} />, eth(r.evidence.totalValue), `${day(r.evidence.firstSeen)} – ${day(r.evidence.lastSeen)}`]}
          extra={(r) => <>
            {r.planted?.map((x) => (
              <p key={x.address} className="planted">A look-alike of this address, <Addr a={x.address} explorer={explorer} />, was planted in your history on {day(x.firstSeen)}, tx <Txs hashes={[x.tx]} explorer={explorer} />. It is excluded.</p>
            ))}
            {mostlyTokens(r) ? <p className="scope-note">Whitelisted for ETH payments via Niyam. Token payments to this address are not enforced (see README scope).</p> : null}
          </>} />
      </Section>

      <Section title="Targets" sub="Contracts the subject called successfully, per function selector.">
        <RuleTable rules={rb.targets} explorer={explorer} lab={lab} cols={['Contract', 'Function', 'Calls', 'Last']} cell={(r) => [<Addr key="a" a={r.subject} explorer={explorer} label={lab(r.subject)} />, <code key="s">{SELECTOR_NAMES[r.selector!] ?? r.selector}</code>, `${r.evidence.occurrences}×`, day(r.evidence.lastSeen)]} />
      </Section>

      <Section title="Risks — shown, never enforced" sub="Token approvals and ERC-20 activity. The Bloxchain guard does not enforce ERC-20 recipients; revoke approvals from your own wallet.">
        {approvals.length ? (
          <table><thead><tr><th>Token</th><th>Spender</th><th>Allowance</th><th>Last approved</th><th>Proposal</th></tr></thead><tbody>
            {approvals.map((r) => (
              <tr key={r.id}>
                <td><Addr a={r.token!} explorer={explorer} label={r.tokenSymbol} /></td>
                <td><Addr a={r.subject} explorer={explorer} label={lab(r.subject)} /></td>
                <td>{r.unlimited ? <span className="warn">unlimited</span> : r.allowance}</td>
                <td>{day(r.evidence.firstSeen)} <Txs hashes={r.evidence.sampleTxs.slice(0, 1)} explorer={explorer} /></td>
                <td>{r.unlimited || r.stale ? <span className="warn">revoke{r.stale ? ' (stale)' : ''}</span> : 'review'}</td>
              </tr>))}
          </tbody></table>
        ) : <p className="muted">No live ERC-20 approvals.</p>}
        {otherRisks.length ? <RiskList risks={otherRisks} explorer={explorer} lab={lab} /> : null}
      </Section>

      <Section title="Hazards" sub="Look-alike pairs already in this history: a shared prefix or suffix of four or more hex characters. A pair is held back unless one side was paid two or more times and the other only ever appeared by spoof (planted); if you signed payments to both, you may have paid a look-alike.">
        {rb.hazards.length ? <HazardList hazards={rb.hazards} explorer={explorer} /> : <p className="muted">No look-alike pairs.</p>}
      </Section>

      <Section title="Shape" sub="A proposal. You move your own funds.">
        <dl className="shape">
          <dt>Balance</dt><dd>{eth(rb.shape.balanceWei)}</dd>
          <dt>Spend float</dt><dd>{eth(rb.shape.spendFloatWei)} <span className="muted">— the only hard limit on the fast path</span></dd>
          <dt>Vault</dt><dd>{eth(rb.shape.vaultWei)}, payments wait {rb.shape.vaultTimeLockSec / 86_400} day</dd>
          {rb.advisory.filter((r) => r.kind === 'cap').map((r) => <Fragment key={r.id}><dt>Advisory cap</dt><dd>{eth(r.evidence.totalValue)} <span className="muted">— watcher flag only, not enforced on-chain</span></dd></Fragment>)}
        </dl>
        <p className="muted small">{rb.shape.basis}</p>
      </Section>
    </div>
  );
}

function Section({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  return <section className="rb-section"><h3>{title}</h3><p className="muted small">{sub}</p>{children}</section>;
}

function Assets({ r }: { r: Rule }) {
  return <>{(r.assets ?? []).map((a, i) => <span key={i} className="asset">{i ? ', ' : ''}{a.count}× {a.asset === 'ETH' ? 'ETH' : <span title={a.asset}>{a.symbol ?? short(a.asset)}</span>}</span>)}</>;
}

function RuleTable({ rules, explorer, cols, cell, extra }: { rules: Rule[]; explorer: string; lab: (a: string) => string | undefined; cols: string[]; cell: (r: Rule) => React.ReactNode[]; extra?: (r: Rule) => React.ReactNode }) {
  if (!rules.length) return <p className="muted">None.</p>;
  return (
    <table><thead><tr>{cols.map((c) => <th key={c}>{c}</th>)}<th>Status</th></tr></thead><tbody>
      {rules.map((r) => (
        <Fragment key={r.id}>
          <tr className={r.included ? '' : 'held'}>
            {cell(r).map((c, i) => <td key={i}>{c}</td>)}
            <td>{r.included ? 'proposed' : <span className="warn">held back</span>}</td>
          </tr>
          <tr className="why"><td colSpan={cols.length + 1}>
            {shorten(r.rationale)} {r.rationaleSource === 'model' ? <span className="tag">model</span> : null} <Txs hashes={r.evidence.sampleTxs} explorer={explorer} />
            {extra?.(r)}
          </td></tr>
        </Fragment>
      ))}
    </tbody></table>
  );
}

function RiskList({ risks, explorer, lab }: { risks: Risk[]; explorer: string; lab: (a: string) => string | undefined }) {
  return (
    <ul className="risks">{risks.map((r) => (
      <li key={r.id}>
        <Addr a={r.subject} explorer={explorer} label={lab(r.subject)} />{r.token ? <> · token <Addr a={r.token} explorer={explorer} label={r.tokenSymbol} /></> : null} — {r.evidence.occurrences}×, last {day(r.evidence.lastSeen)}. <span className="muted">{shorten(r.detail)}</span>
      </li>))}
    </ul>
  );
}

function HazardList({ hazards, explorer }: { hazards: Hazard[]; explorer: string }) {
  const shown = hazards.slice(0, 25);
  return (
    <>
      <ul className="hazards">{shown.map((z) => (
        <li key={`${z.a}${z.b}`}>
          <span className={z.severity === 'high' ? 'warn' : 'muted'}>{z.severity}</span>
          <span className={`tag verdict-${z.verdict}`}>{VERDICT[z.verdict]}</span>
          <div className="pair">
            {[z.a, z.b].map((a) => (
              <div key={a}>
                <a href={`${explorer}/address/${a}`} target="_blank" rel="noreferrer" title={a}><Diff a={a} other={a === z.a ? z.b : z.a} /></a>
                {a === z.poison ? <span className="tag warn">poison</span> : a === z.genuine ? <span className="tag">genuine</span> : a === z.suspect ? <span className="tag warn">likely look-alike</span> : null}
                <span className="muted small"> {z.roles[a]?.join('; ')}{z.signed?.[a]?.payments ? ` · you signed ${z.signed[a]!.payments} payment(s), ${eth(z.signed[a]!.paidWei)}` : ''}</span>
              </div>
            ))}
          </div>
        </li>))}
      </ul>
      {hazards.length > shown.length ? <p className="muted small">{hazards.length - shown.length} more pairs not shown.</p> : null}
    </>
  );
}

const VERDICT: Record<Hazard['verdict'], string> = {
  planted: 'planted: you never signed anything to one side',
  'paid-both': 'you may have paid a look-alike',
  unclear: 'held back',
};

/**
 * The address, truncated, with enough of each end to show what the pair shares: the shared characters plus
 * one, at least four. Characters that differ from the pair are highlighted.
 */
function Diff({ a, other }: { a: string; other: string }) {
  const x = a.slice(2), y = other.slice(2);
  let p = 0; while (p < 40 && x[p]?.toLowerCase() === y[p]?.toLowerCase()) p++;
  let q = 0; while (q < 40 && x[39 - q]?.toLowerCase() === y[39 - q]?.toLowerCase()) q++;
  const head = Math.min(20, Math.max(4, p + 1)), tail = Math.min(20, Math.max(4, q + 1));
  const mark = (s: string, from: number) => [...s].map((ch, i) => (ch.toLowerCase() === y[from + i]?.toLowerCase() ? ch : <mark key={from + i}>{ch}</mark>));
  return <code>0x{mark(x.slice(0, head), 0)}…{mark(x.slice(40 - tail), 40 - tail)}</code>;
}
