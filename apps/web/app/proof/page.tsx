import type { Metadata } from 'next';
import { pageMeta } from '../page-meta';
import type { ReactNode } from 'react';
import { PROOF, RUNS_LINE, type ProofGroup, type ProofRow } from '../proof-data';
import { short, shorten, utc, ist } from '../format';
import { ClockStatus, ClockTimeline } from './clock-status';
import { Fortress, KeyMap, outcome, type Actor } from './diagrams';
import { HashOpen } from './hash-open';

export const metadata: Metadata = pageMeta('Proof on Base Sepolia', 'Every on-chain proof step against the deployed Bloxchain accounts: what was tried, by whom, and where it ended.');

/** A clock's recorded end, in plain words: the owner's approval of the Vault payment, or the guardian's recovery. */
function approvalText(a: { status: string; by: string }): string {
  if (a.status === 'COMPLETED' && a.by === 'OWNER') return 'approved by the owner';
  if (a.status === 'COMPLETED' && a.by === 'GUARDIAN') return 'recovery completed by the guardian';
  return `${a.status.toLowerCase()} by the ${a.by.toLowerCase()}`;
}

/** Inline Markdown from the README table: [text](url), `code`, **bold**. Addresses are shortened. */
function Md({ s }: { s: string }) {
  const out: ReactNode[] = [];
  const re = /\[([^\]]+)\]\(([^)]+)\)|`([^`]+)`|\*\*([^*]+)\*\*/g;
  let last = 0, m: RegExpExecArray | null, k = 0;
  while ((m = re.exec(s))) {
    if (m.index > last) out.push(shorten(s.slice(last, m.index)));
    if (m[1] !== undefined) {
      const href = m[2]!.startsWith('http') ? m[2]! : `https://github.com/aditi3175/Niyam/blob/main/${m[2]}`;
      out.push(<a key={k++} href={href} target="_blank" rel="noreferrer">{shorten(m[1])}</a>);
    } else if (m[3] !== undefined) out.push(<code key={k++}>{shorten(m[3])}</code>);
    else out.push(<strong key={k++}>{shorten(m[4]!)}</strong>);
    last = re.lastIndex;
  }
  if (last < s.length) out.push(shorten(s.slice(last)));
  return <>{out}</>;
}

type State = 'ok' | 'refused' | 'info';
const stateOf = (r: ProofRow): State => (!r.ok || r.actual.startsWith('not run') ? 'info' : /^reverted/.test(r.actual) ? 'refused' : 'ok');
/** A step listed in the run but deliberately not executed on-chain. */
const NOT_RUN_TIP = 'Listed in the proof run for completeness; not executed on-chain, by design.';

/** The transaction hash out of a Basescan link, shortened for display (the full hash is the link and its title). */
const txOf = (link?: string) => link?.match(/\/tx\/(0x[0-9a-fA-F]{64})/)?.[1];
const shortTx = (h: string) => `${h.slice(0, 10)}…${h.slice(-6)}`;
const MARK: Record<State, string> = { ok: '✓', refused: '✕', info: '·' };

/** What a step's result means, in plain words (the error name and record status come from proof-data). */
const PLAIN: Record<string, string> = {
  TargetNotWhitelisted: 'Refused: not on the rulebook',
  NoPermission: 'Refused: wrong role for this call',
  SignerNotAuthorized: 'Refused: not the owner’s signature',
  InvalidSignature: 'Refused: invalid signature',
  InvalidSignatureLength: 'Refused: invalid signature',
  NotSupported: 'Refused: call not supported',
  InvalidPayment: 'Refused: payment not allowed',
  ResourceNotFound: 'Refused: no such request',
  OnlyCallableByContract: 'Refused: rules change only through governance',
  COMPLETED: 'Completed',
  PENDING: 'Waiting on the one-day lock',
  CANCELLED: 'Cancelled before release',
  FAILED: 'Recorded as failed; nothing moved',
  success: 'Succeeded',
  'documented, not executed': 'Not run, by design',
  recorded: 'Recorded',
};
const plainOf = (r: ProofRow) => { const o = outcome(r.actual); return PLAIN[o] ?? (stateOf(r) === 'refused' ? `Refused: ${o}` : o); };

/** One proof step: mark, id and what happened. The error code, transaction and who/what open under Details. */
function Step({ r }: { r: ProofRow }) {
  const st = stateOf(r);
  const tx = txOf(r.link);
  return (
    <li id={`step-${r.id}`} data-proof-row={r.id} className={`step-row is-${st}`}>
      <span className="sr-mark" aria-hidden>{MARK[st]}</span>
      <code className="sr-id">{r.id}</code>
      <span className="sr-out" title={r.actual.startsWith('not run') ? NOT_RUN_TIP : undefined}>{plainOf(r)}</span>
      <details className="sr-more">
        <summary>Details<span className="sr-only"> for step {r.id}</span></summary>
        <dl>
          <dt>Result</dt><dd><code>{shorten(r.actual)}</code></dd>
          <dt>Tried</dt><dd>{shorten(r.what)}</dd>
          <dt>Who</dt><dd>{shorten(r.who)}</dd>
          <dt>Expected</dt><dd>{shorten(r.expected)}</dd>
          <dt>Transaction</dt><dd>{tx ? <a className="ext" href={r.link} target="_blank" rel="noreferrer" title={tx}>{shortTx(tx)} ↗</a> : r.link ? <a className="ext" href={r.link} target="_blank" rel="noreferrer">Basescan ↗</a> : 'none'}</dd>
        </dl>
      </details>
    </li>
  );
}

/** The summary row: per group, how many steps were refused and how many were not, in that group's words. */
const CHIP: Record<string, [refused: string, other: string]> = {
  allowed: ['refused', 'allowed'],
  refused: ['look-alike refused', 'look-alike'],
  bypass: ['bypass refused', 'bypass notes'],
  rules: ['one-key refused', 'rule-change notes'],
  guardian: ['guardian refused', 'guardian notes'],
  cancel: ['cancel refused', 'cancel steps'],
  other: ['setup refused', 'setup and findings'],
};
function chipsOf(groups: ProofGroup[]) {
  return groups.flatMap((g) => {
    const refused = g.rows.filter((r) => g.id !== 'other' && stateOf(r) === 'refused').length;
    const rest = g.rows.length - refused;
    const [rl, ol] = CHIP[g.id] ?? ['refused', g.title.toLowerCase()];
    return [
      ...(refused ? [{ id: g.id, n: refused, label: rl, tone: 'bad' }] : []),
      ...(rest ? [{ id: g.id, n: rest, label: ol, tone: g.id === 'allowed' ? 'ok' : 'info' }] : []),
    ];
  });
}

/** Holds column of the README table → which account each actor has a key on. */
function keysOf(holds: string): { role: string | null; vault: boolean; spend: boolean } {
  const role = holds.match(/`([A-Z_]+)`/)?.[1]?.replace(/_ROLE$/, '') ?? null;
  if (!role) return { role: null, vault: false, spend: false };
  if (/both/.test(holds)) return { role, vault: true, spend: true };
  return { role, vault: /Vault/.test(holds), spend: /Spend/.test(holds) };
}
const plain = (md: string) => md.replace(/\*\*|`/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
/** At most n characters, cut at a word. */
const clip = (t: string, n: number) => (t.length <= n ? t : `${t.slice(0, t.lastIndexOf(' ', n))}…`);
/** The agent section's items: which run step, said plainly. Results come from proof-data. */
const AGENT_ITEMS: { id: string; label: string; result?: string }[] = [
  { id: 'A1', label: 'Asks to pay a listed payee' },
  { id: 'A2', label: 'Asks to pay a one-character look-alike' },
  { id: 'A3', label: 'Approves its own request' },
  { id: 'A4', label: 'Cancels a request' },
  { id: 'A5', label: 'Changes the rules' },
  { id: 'A6', label: 'Sends ETH straight out' },
  { id: 'A7-cancel', label: 'Asks again: you cancel it' },
  // at A9 the agent holds no role at all (read back as [] just before), so "wrong role" would be inaccurate
  { id: 'A9', label: 'Asks after you remove it', result: 'Refused: no longer holds the role' },
];

function AgentProof() {
  const { agent } = PROOF;
  const byId = new Map(agent.rows.map((r) => [r.id, r]));
  const items = AGENT_ITEMS.flatMap((it) => { const r = byId.get(it.id); return r ? [{ ...it, r }] : []; });
  return (
    <section id="agent" className="fig agent-proof" aria-labelledby="agent-h">
      <div className="fig-head"><h2 id="agent-h">Your agent can ask. Only you can pay.</h2>
        <p>Your agent holds one role on its own Vault (<a href={agent.account.link} target="_blank" rel="noreferrer"><code>{short(agent.account.address)}</code></a>): it may request a payment. The one-day lock, the approval and the rules stay with you.</p></div>
      <ol className="agent-row">{items.map(({ id, label, result, r }) => {
        const st = stateOf(r);
        const tx = txOf(r.link);
        return (
          <li key={id} id={`agent-${id}`} className={`ag is-${st}`}>
            <span className="ag-mark" aria-hidden>{MARK[st]}</span>
            <span className="ag-t">{label}</span>
            <span className="ag-r">{id === 'A1'
              ? <><ClockStatus txId={agent.clock.txId} vault={agent.account.address} recorded={agent.clock.approval?.status} /> releases {ist(agent.clock.releaseTime)}</>
              : result ?? plainOf(r)}</span>
            {tx ? <a className="ag-tx ext" href={r.link} target="_blank" rel="noreferrer" title={tx}>Basescan<span className="sr-only">: {label}</span> ↗</a> : null}
          </li>
        );
      })}</ol>
      <p className="agent-note">Removing your agent stops new requests. Requests already waiting stay until you approve or cancel them.</p>
      <details className="fine"><summary>Setup and exact results ({agent.setup.length + agent.rows.length} steps)</summary>
        <ul className="step-rows">{[...agent.setup, ...agent.rows].map((r) => <Step key={r.id} r={r} />)}</ul>
      </details>
    </section>
  );
}

const stepsIn = (md: string) => [...new Set([...md.matchAll(/\[([0-9a-z-]+)\]\(/g)].map((m) => m[1]!))];

export default function ProofPage() {
  const { run, accounts, proofAccount, who, groups, clocks } = PROOF;
  const head = groups.filter((g) => g.id !== 'other');
  const other = groups.find((g) => g.id === 'other');
  const byId = new Map(groups.flatMap((g) => g.rows).map((r) => [r.id, r]));
  const ordered = [...head, ...(other ? [other] : [])];
  const allRows = ordered.flatMap((g) => g.rows);
  const fromRun = allRows.filter((r) => r.source.startsWith('proof-')).length;
  const extra = allRows.length - fromRun;
  const extraRuns = [...new Set(allRows.filter((r) => !r.source.startsWith('proof-')).map((r) => r.source.split('-')[0]!))];
  const chips = chipsOf(ordered);
  const actors: Actor[] = who.rows.map((r) => {
    const k = keysOf(r[2] ?? '');
    const name = plain(r[0] ?? '').replace(/\s*\(.*\)$/, '');
    return {
      name, kind: clip(plain(r[1] ?? '').split(',')[0]!, 22), ...k,
      refused: stepsIn(r[4] ?? '').map((id) => ({ id, err: byId.has(id) ? outcome(byId.get(id)!.actual) : '' })),
      note: k.role ? undefined : `holds nothing, so can move nothing`,
    };
  });
  return (
    <main id="main" className="wide proof-page">
      <HashOpen />
      <header className="doc-head">
        <div>
          <p className="kicker">Proof · Base Sepolia (84532)</p>
          <h1>{PROOF.totals.steps} steps on-chain. <em>{PROOF.totals.failed} failed.</em></h1>
          <p className="sub">{PROOF.totals.refused} attempts refused by the account itself, across {PROOF.totals.runs} runs: {RUNS_LINE}. Follow each one to where it ended.</p>
        </div>
        <dl className="facts">
          <dt>Runs</dt><dd>{PROOF.runs.map((r, i) => <span key={r.id}>{i ? ' · ' : ''}{r.at.slice(0, 16).replace('T', ' ')} UTC ({r.name.replace(/^the /, '')})</span>)}</dd>
          <dt>Contracts</dt><dd><code>@bloxchain/contracts {run.packages.contracts}</code></dd>
          <dt>Accounts</dt>
          <dd>
            proof <a href={proofAccount.link} target="_blank" rel="noreferrer"><code>{short(proofAccount.address)}</code></a>
            {' · '}Vault <a href={accounts.vault.link} target="_blank" rel="noreferrer"><code>{short(accounts.vault.address)}</code></a>
            {' · '}Spend <a href={accounts.spend.link} target="_blank" rel="noreferrer"><code>{short(accounts.spend.address)}</code></a>
          </dd>
          <dt>Source</dt><dd>{PROOF.sources.length} files in <code>docs/onchain</code></dd>
        </dl>
      </header>

      <AgentProof />

      <section className="fig" aria-labelledby="flow-h">
        <div className="fig-head"><h2 id="flow-h"><span className="sec-n" aria-hidden>१</span>Every attempt, aimed at the account</h2><p>Payments to a listed payee get in. Everything else stops at the check that refused it.</p></div>
        <Fortress groups={head} />
      </section>

      <section id="keys" className="fig" aria-labelledby="who-h">
        <div className="fig-head"><h2 id="who-h"><span className="sec-n" aria-hidden>२</span>Who holds which key</h2><p>Every key alone is refused. Two keys together open it. Watch it try.</p></div>
        <KeyMap actors={actors} />
        <details className="fine"><summary>The full roles table</summary>
          <ul>{who.rows.map((r, i) => <li key={i}><Md s={r[0] ?? ''} /> ({plain(r[1] ?? '')}): <Md s={r[3] ?? ''} />. Cannot: <Md s={r[4] ?? ''} /></li>)}</ul>
          <p><Md s={who.note} /></p>
        </details>
      </section>

      <section id="clocks" className="fig" aria-labelledby="clocks-h">
        <div className="fig-head"><h2 id="clocks-h"><span className="sec-n" aria-hidden>३</span>Time-locked clocks</h2><p>Requested on the deployed Vault. Nothing moves until the lock runs out and the owner approves.</p></div>
        <ClockTimeline clocks={clocks} />
        <ul className="clock-list">{clocks.map((c) => (
          <li key={c.txId} data-clock={c.clock}>
            <span className="cl-n">clock {c.clock}</span>
            <span className="cl-what">{c.what}</span>
            <ClockStatus txId={c.txId} vault={accounts.vault.address} recorded={c.approval?.status} />
            <span className="cl-when">{utc(c.releaseTime)} · {ist(c.releaseTime)}</span>
            <span className="cl-who">{c.approveBy}</span>
            <a className="ext" href={c.requestLink} target="_blank" rel="noreferrer">request ↗</a>
            {c.approval ? <a className="ext" href={c.approval.link} target="_blank" rel="noreferrer">{approvalText(c.approval)} ↗</a> : null}
          </li>
        ))}</ul>
      </section>

      <section id="steps" className="fig" aria-labelledby="steps-h">
        <div className="fig-head"><h2 id="steps-h"><span className="sec-n" aria-hidden>४</span>Every step</h2>
          <p>{allRows.length} rows: the {fromRun} steps of the proof run{extra ? `, plus ${extra} from the ${extraRuns.join(' and ')} runs` : ''}. Open a group to see its steps.</p></div>
        <ul className="step-chips" aria-label="Steps by result">
          {chips.map((c) => <li key={`${c.id}-${c.tone}`} className={`is-${c.tone}`}><a href={`#${c.id}`}><b>{c.n}</b> {c.label}</a></li>)}
        </ul>
        <div className="step-groups">
          {ordered.map((g) => (
            <details key={g.id} id={g.id} className="step-group">
              <summary>
                <h3 id={`${g.id}-h`}>{g.title} <span className="step-count">{g.rows.length}</span></h3>
                <span className="sg-note">{g.note}</span>
              </summary>
              <ul className="step-rows" aria-labelledby={`${g.id}-h`}>{g.rows.map((r) => <Step key={r.id} r={r} />)}</ul>
            </details>
          ))}
        </div>
      </section>
    </main>
  );
}
