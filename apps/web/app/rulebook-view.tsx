'use client';

import { Fragment } from 'react';
import type { Hazard, Risk, Rule, Rulebook } from '@niyam/author';
import { AddrDiff } from './addr-diff';
import { clean } from './format';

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
const shorten = (text: string) => clean(text).replace(/0x[0-9a-fA-F]{40}(?![0-9a-fA-F])/g, short);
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

/** `shownAbove`: look-alike pairs already shown in the result summary, left out here so nothing appears twice. */
export function RulebookView({ rb, explorer, cache, shownAbove = [] }: { rb: Rulebook; explorer: string; cache?: { hit: boolean; coveredBlock: number; checkedBlock: number }; shownAbove?: Hazard[] }) {
  const hazards = rb.hazards.filter((z) => !shownAbove.includes(z));
  const included = rb.payees.filter((p) => p.included).length;
  const approvals = rb.risks.filter((r) => r.kind === 'approval');
  const otherRisks = rb.risks.filter((r) => r.kind !== 'approval');
  const planted = rb.hazards.filter((z) => z.verdict === 'planted').length;
  const otherRiskN = rb.risks.filter((r) => r.kind === 'native-to-contract').length;
  const tokenRisks = rb.risks.length - otherRiskN;

  return (
    <div className="result" aria-live="polite">
      <h2>Rulebook for <Addr a={rb.subject} explorer={explorer} /> on {rb.network === 'base' ? 'Base' : 'Base Sepolia'}</h2>

      {rb.alerts?.length ? (
        <div className="error-box alert-loud" role="alert">
          {rb.alerts.map((a, i) => <p key={i}><strong>{shorten(a)}</strong></p>)}
        </div>
      ) : null}

      <ul className="summary" aria-label="Summary" data-summary="">
        <li><strong>{included}</strong>allowed payee{included === 1 ? '' : 's'}</li>
        <li><strong>{rb.payees.filter((p) => !p.included).length + rb.targets.filter((t) => !t.included).length}</strong>held back</li>
        <li><strong>{rb.stats.paidOnce}</strong>paid once (never proposed)</li>
        <li className={planted ? 'hot' : undefined}><strong>{planted}</strong>planted look-alike{planted === 1 ? '' : 's'}</li>
        <li><strong>{tokenRisks}</strong>token risk{tokenRisks === 1 ? '' : 's'}</li>
        {otherRiskN ? <li><strong>{otherRiskN}</strong>ETH-to-contract risk{otherRiskN === 1 ? '' : 's'}</li> : null}
        {rb.targets.filter((t) => t.included).length ? <li><strong>{rb.targets.filter((t) => t.included).length}</strong>app{rb.targets.filter((t) => t.included).length === 1 ? '' : 's'} (opt-in)</li> : null}
        <li>blocks 0–{rb.coverage.toBlock.toLocaleString('en-US')}</li>
      </ul>


      {rb.blocked.length ? (
          <div className="error-box" role="alert">
            {rb.blocked.map((b, i) => <p key={i}><strong>{shorten(b)}</strong></p>)}
            <ul>{rb.coverage.gaps.map((g, i) => <li key={i}>{g.source}: blocks {g.fromBlock.toLocaleString('en-US')}–{g.toBlock.toLocaleString('en-US')} — {shorten(g.reason)}</li>)}</ul>
          </div>
        ) : null}

      <Section title="Look-alikes" sub="Pairs already in this history that share their first and last characters. A planted look-alike is never proposed.">
        {hazards.length ? <LookalikeCards hazards={hazards} payees={rb.payees} explorer={explorer} /> : <p className="muted">{shownAbove.length ? 'No other look-alike pairs.' : 'No look-alike pairs.'}</p>}
      </Section>

      <Section title="Payees" sub={`EOAs the subject paid two or more times. Enforced on-chain for ETH only, through niyamPay(). ${included} proposed; ${rb.payees.length - included} held back; ${rb.stats.paidOnce} paid once (never proposed).`}>
        <RuleTable rules={rb.payees} explorer={explorer} cols={['Payee', 'Paid', 'ETH total', 'First – last']}
          cell={(r) => [<Addr key="a" a={r.subject} explorer={explorer} />, <Assets key="p" r={r} />, eth(r.evidence.totalValue), `${day(r.evidence.firstSeen)} – ${day(r.evidence.lastSeen)}`]}
          extra={(r) => <>
            {r.planted?.map((x) => (
              <p key={x.address} className="planted">A look-alike of this address, <Addr a={x.address} explorer={explorer} />, was planted in your history on {day(x.firstSeen)}, tx <Txs hashes={[x.tx]} explorer={explorer} />. It is excluded.</p>
            ))}
            {mostlyTokens(r) ? <p className="scope-note">Whitelisted for ETH payments via Niyam. Token payments to this address are not enforced.</p> : null}
          </>} />
      </Section>

      <Section title="Targets" sub="Contracts the subject called successfully, per function selector.">
        <RuleTable rules={rb.targets} explorer={explorer} cols={['Contract', 'Function', 'Calls', 'Last']} cell={(r) => [<Addr key="a" a={r.subject} explorer={explorer} />, <code key="s">{SELECTOR_NAMES[r.selector!] ?? r.selector}</code>, `${r.evidence.occurrences}×`, day(r.evidence.lastSeen)]} />
      </Section>

      <Section title="Risks — shown, never enforced" sub="Token approvals and ERC-20 activity. The Bloxchain guard does not enforce ERC-20 recipients; revoke approvals from your own wallet.">
        {approvals.length ? (
          <div className="table-wrap"><table><thead><tr><th>Token</th><th>Spender</th><th>Allowance</th><th>Last approved</th><th>Proposal</th></tr></thead><tbody>
            {approvals.map((r) => (
              <tr key={r.id}>
                <td><Addr a={r.token!} explorer={explorer} label={r.tokenSymbol} /></td>
                <td><Addr a={r.subject} explorer={explorer} /></td>
                <td>{r.unlimited ? <span className="warn">unlimited</span> : r.allowance}</td>
                <td>{day(r.evidence.firstSeen)} <Txs hashes={r.evidence.sampleTxs.slice(0, 1)} explorer={explorer} /></td>
                <td>{r.unlimited || r.stale ? <span className="warn">revoke{r.stale ? ' (stale)' : ''}</span> : 'review'}</td>
              </tr>))}
          </tbody></table></div>
        ) : <p className="muted">No live ERC-20 approvals.</p>}
        {otherRisks.length ? <RiskList risks={otherRisks} explorer={explorer} /> : null}
      </Section>


      <Section title="Shape" sub="A proposal. You move your own funds.">
        <dl className="shape">
          <dt>Balance</dt><dd>{eth(rb.shape.balanceWei)}</dd>
          <dt>Spend float</dt><dd>{eth(rb.shape.spendFloatWei)} <span className="muted">— the only hard limit on the fast path</span></dd>
          <dt>Vault</dt><dd>{eth(rb.shape.vaultWei)}, payments wait {rb.shape.vaultTimeLockSec / 86_400} day</dd>
          {rb.advisory.filter((r) => r.kind === 'cap').map((r) => <Fragment key={r.id}><dt>Advisory cap</dt><dd>{eth(r.evidence.totalValue)} <span className="muted">— advisory only, not enforced on-chain</span></dd></Fragment>)}
        </dl>
        <p className="muted small">{rb.shape.basis}</p>
      </Section>

      <section className="coverage rb-section" aria-label="Coverage">
        <p>
          <strong>Coverage:</strong> blocks 0–{rb.coverage.toBlock.toLocaleString('en-US')} ({rb.stats.transfers.toLocaleString('en-US')} transfers, {rb.stats.calls.toLocaleString('en-US')} contract calls, {rb.stats.approvals} live approvals).
          {cache?.hit ? <> Served from cache: no activity between block {cache.coveredBlock.toLocaleString('en-US')} and {cache.checkedBlock.toLocaleString('en-US')}.</> : null}
        </p>
        {rb.blocked.length ? <p className="warn">Incomplete: see the coverage error above.</p> : <p className="ok">Complete: every source covered the full range.</p>}
        <ul className="notes">{rb.coverage.notes.map((n, i) => <li key={i}>{shorten(n)}</li>)}</ul>
        <p className="muted small">{rb.model.note}</p>
      </section>
    </div>
  );
}

function Section({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  return <section className="rb-section"><h3>{title}</h3><p className="muted small">{sub}</p>{children}</section>;
}

function Assets({ r }: { r: Rule }) {
  return <>{(r.assets ?? []).map((a, i) => <span key={i} className="asset">{i ? ', ' : ''}{a.count}× {a.asset === 'ETH' ? 'ETH' : <span title={a.asset}>{a.symbol ?? short(a.asset)}</span>}</span>)}</>;
}

function RuleTable({ rules, explorer, cols, cell, extra }: { rules: Rule[]; explorer: string; cols: string[]; cell: (r: Rule) => React.ReactNode[]; extra?: (r: Rule) => React.ReactNode }) {
  if (!rules.length) return <p className="muted">None.</p>;
  return (
    <div className="table-wrap"><table><thead><tr>{cols.map((c) => <th key={c}>{c}</th>)}<th>Status</th></tr></thead><tbody>
      {rules.map((r) => (
        <Fragment key={r.id}>
          <tr className={r.included ? '' : 'held'}>
            {cell(r).map((c, i) => <td key={i}>{c}</td>)}
            <td>{r.included ? 'proposed' : <span className="warn">held back</span>}</td>
          </tr>
          <tr className="why"><td colSpan={cols.length + 1}>
            {extra?.(r)}
            <details className="evidence">
              <summary>Show evidence</summary>
              {shorten(r.rationale)} <Txs hashes={r.evidence.sampleTxs} explorer={explorer} />
            </details>
          </td></tr>
        </Fragment>
      ))}
    </tbody></table></div>
  );
}

function RiskList({ risks, explorer }: { risks: Risk[]; explorer: string }) {
  return (
    <ul className="risks">{risks.map((r) => (
      <li key={r.id}>
        <Addr a={r.subject} explorer={explorer} />{r.token ? <> · token <Addr a={r.token} explorer={explorer} label={r.tokenSymbol} /></> : null} — {r.evidence.occurrences}×, last {day(r.evidence.lastSeen)}. <span className="muted">{shorten(r.detail)}</span>
      </li>))}
    </ul>
  );
}

const VERDICT: Record<Hazard['verdict'], string> = {
  planted: 'planted look-alike',
  'paid-both': 'you may have paid a look-alike',
  unclear: 'held back',
};

/**
 * One card per look-alike pair: both FULL addresses stacked, monospace, with only the characters that differ at the
 * same position highlighted. Each side is labelled from the history (paid n×, or never signed to), with the date and
 * transaction where it first appeared. The one place on this page where a full address is shown: it is the point.
 */
export function LookalikeCards({ hazards, payees, explorer }: { hazards: Hazard[]; payees: Rule[]; explorer: string }) {
  const shown = [...hazards].sort((x, y) => (x.severity === y.severity ? 0 : x.severity === 'high' ? -1 : 1)).slice(0, 25);
  return (
    <>
      <div className="lookalikes">{shown.map((z) => {
        const sides = [z.a, z.b].sort((x, y) => (z.signed[y]?.payments ?? 0) - (z.signed[x]?.payments ?? 0));
        return (
          <article key={`${z.a}${z.b}`} className={`lookalike ${z.severity}`} data-lookalike={z.verdict}>
            <header>
              <span className={`tag verdict-${z.verdict}`}>{VERDICT[z.verdict]}</span>
              <span className="muted">{z.severity} · {z.sharedPrefix} leading + {z.sharedSuffix} trailing characters shared</span>
            </header>
            <p className="caption">Highlighted: the matching start and end, all most people check. Dimmed: the middle, where they differ.</p>
            {sides.map((a) => {
              const other = a === sides[0] ? sides[1]! : sides[0]!;
              const sd = z.signed[a];
              const spoof = payees.flatMap((p) => p.planted ?? []).find((x) => x.address.toLowerCase() === a.toLowerCase());
              const firstTx = spoof?.tx ?? sd?.firstTx;
              const firstSeen = spoof?.firstSeen ?? sd?.firstSeen ?? 0;
              const isPoison = a === z.poison || (!sd?.interactions && z.verdict !== 'paid-both');
              const label = a === z.genuine ? <><strong>your payee</strong>: paid {sd?.payments ?? 0}×</>
                : a === z.poison ? <><strong>planted look-alike</strong>: you never signed to it</>
                : a === z.suspect ? <><strong>likely look-alike</strong> (appeared later): you paid it {sd?.payments ?? 0}×</>
                : sd?.payments ? <><strong>you paid it</strong> {sd.payments}×</>
                : <><strong>never signed to</strong>: {(z.roles[a] ?? []).join('; ') || 'appeared in your history'}</>;
              return (
                <div key={a} className="side">
                  <p className={`label${isPoison ? ' poison' : ''}`}>{label}</p>
                  <div className="addr-row"><a href={`${explorer}/address/${a}`} target="_blank" rel="noreferrer" className="addr" title={a}><AddrDiff a={a} other={other} /></a></div>
                  <p className="meta">
                    first appeared {day(firstSeen)}
                    {firstTx && !firstTx.startsWith('0xdead') ? <> · <a href={`${explorer}/tx/${firstTx}`} target="_blank" rel="noreferrer">tx <code>{firstTx.slice(0, 10)}</code></a></> : null}
                    {sd?.payments ? <> · {eth(sd.paidWei)} paid</> : null}
                  </p>
                </div>
              );
            })}
          </article>
        );
      })}</div>
      {hazards.length > shown.length ? <p className="muted small">{hazards.length - shown.length} more pairs not shown.</p> : null}
    </>
  );
}
