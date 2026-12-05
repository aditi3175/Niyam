import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { PROOF, REFUSED_ATTEMPTS, type ProofRow } from '../proof-data';
import { short, shorten, utc, ist } from '../format';
import { ClockStatus, ClockTimeline } from './clock-status';
import { Fortress, KeyMap, outcome, type Actor } from './diagrams';
import { StepPops } from './step-pops';

export const metadata: Metadata = {
  title: 'Proof on Base Sepolia',
  description: 'Every on-chain proof step against the deployed Bloxchain accounts: what was tried, by whom, and where it ended.',
};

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

/** One proof step as a row: status, id, result, and its transaction. The full record opens in place. */
function Step({ r }: { r: ProofRow }) {
  const st = stateOf(r);
  const tx = txOf(r.link);
  return (
    <li id={`step-${r.id}`} data-proof-row={r.id} className={`step-row is-${st}`}>
      <span className="sr-mark" aria-hidden>{MARK[st]}</span>
      <code className="sr-id">{r.id}</code>
      <span className="sr-out" title={r.actual.startsWith('not run') ? NOT_RUN_TIP : undefined}>
        <span className="sr-only">{st === 'refused' ? 'Refused: ' : st === 'ok' ? 'Passed: ' : 'Note: '}</span>{outcome(r.actual)}
      </span>
      {tx ? <a className="sr-tx" href={r.link} target="_blank" rel="noreferrer" title={tx}>{shortTx(tx)} ↗</a> : r.link ? <a className="sr-tx" href={r.link} target="_blank" rel="noreferrer">Basescan ↗</a> : <span className="sr-tx none">no tx</span>}
      <details className="sr-more">
        <summary>Details<span className="sr-only"> for step {r.id}</span></summary>
        <dl>
          <dt>Tried</dt><dd>{shorten(r.what)}</dd>
          <dt>Who</dt><dd>{shorten(r.who)}</dd>
          <dt>Expected</dt><dd>{shorten(r.expected)}</dd>
          <dt>Actual</dt><dd><code>{shorten(r.actual)}</code></dd>
        </dl>
      </details>
    </li>
  );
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
const stepsIn = (md: string) => [...new Set([...md.matchAll(/\[([0-9a-z-]+)\]\(/g)].map((m) => m[1]!))];

export default function ProofPage() {
  const { run, accounts, proofAccount, who, groups, clocks } = PROOF;
  const head = groups.filter((g) => g.id !== 'other');
  const other = groups.find((g) => g.id === 'other');
  const byId = new Map(groups.flatMap((g) => g.rows).map((r) => [r.id, r]));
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
      <StepPops />
      <header className="doc-head">
        <div>
          <p className="kicker">Proof · Base Sepolia (84532)</p>
          <h1>{run.steps} steps on-chain. <em>{run.failed} failed.</em></h1>
          <p className="sub">{REFUSED_ATTEMPTS} attempts refused by the account itself. Follow each one to where it ended.</p>
        </div>
        <dl className="facts">
          <dt>Run</dt><dd>{run.at.slice(0, 16).replace('T', ' ')} UTC</dd>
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
            <a href={c.requestLink} target="_blank" rel="noreferrer">request ↗</a>
            {c.approval ? <a href={c.approval.link} target="_blank" rel="noreferrer">{c.approval.status} by {c.approval.by} ↗</a> : null}
          </li>
        ))}</ul>
      </section>

      <section id="steps" className="fig" aria-labelledby="steps-h">
        <div className="fig-head"><h2 id="steps-h"><span className="sec-n" aria-hidden>४</span>Every step</h2><p>Each step with its transaction. Open Details for what was tried, by whom.</p></div>
        <div className="step-groups">
          {[...head, ...(other ? [other] : [])].map((g) => (
            <div key={g.id} id={g.id} className="step-group" role="group" aria-labelledby={`${g.id}-h`}>
              <div className="step-group-head">
                <h3 id={`${g.id}-h`}>{g.title} <span className="step-count">{g.rows.length}</span></h3>
                <p>{g.note}</p>
              </div>
              <ul className="step-rows">{g.rows.map((r) => <Step key={r.id} r={r} />)}</ul>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
