import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { PROOF, REFUSED_ATTEMPTS, type ProofRow } from '../proof-data';
import { short, shorten, utc, ist } from '../format';
import { ClockStatus, ClockTimeline } from './clock-status';
import { outcome } from './diagrams';
import { RefusedGrid, KeysDiagram } from '../home-diagrams';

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
const MARK: Record<State, string> = { ok: '✓', refused: '✕ refused', info: '–' };

/** Each group: a 2–5-word heading and one line. The rows and their links come from the evidence unchanged. */
const GROUPS: Record<string, { title: string; line: string }> = {
  allowed: { title: 'What got through', line: 'A listed payee, signed by the owner, is paid.' },
  refused: { title: 'The look-alike', line: 'Same owner, valid signature, one character off.' },
  bypass: { title: 'Other routes out', line: 'Every other way for ETH to leave the account.' },
  rules: { title: 'One key alone', line: 'One key tries to add the look-alike to the list.' },
  guardian: { title: 'The guardian', line: 'It can recover the account, never spend from it.' },
  cancel: { title: 'Cancelled in time', line: 'A time-locked payment, cancelled before release.' },
  other: { title: 'Setup steps', line: 'Mint, funding, rule sets, read-backs, and one finding.' },
};

/** One group as a table: step, what was tried, how it ended, its transaction. On phones each row stacks. */
function StepTable({ id, rows, bare = false }: { id: string; rows: ProofRow[]; bare?: boolean }) {
  const g = GROUPS[id]!;
  return (
    <section id={id} className="pf-group" aria-label={g.title}>
      {bare ? null : <><h3 id={`${id}-h`}>{g.title} <span className="count">{rows.length}</span></h3><p className="pf-line">{g.line}</p></>}
      <table className="pf-table">
        <thead><tr><th scope="col">Step</th><th scope="col">What was tried</th><th scope="col">Result</th><th scope="col"><span className="sr-only">Transaction</span></th></tr></thead>
        <tbody>
          {rows.map((r) => {
            const st = stateOf(r);
            return (
              <tr key={r.id} id={`step-${r.id}`} data-proof-row={r.id} className={`is-${st}`}>
                <td className="pf-id"><code>{r.id}</code></td>
                <td className="pf-what">{shorten(r.what)}<span className="pf-who">{shorten(r.who)}</span></td>
                <td className="pf-res"><b>{MARK[st]}</b> <code title={shorten(r.actual)}>{outcome(r.actual)}</code></td>
                <td className="pf-tx">{r.link ? <a href={r.link} target="_blank" rel="noreferrer">tx ↗</a> : <span className="muted">no tx</span>}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

const plain = (md: string) => md.replace(/\*\*|`/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');

export default function ProofPage() {
  const { run, accounts, proofAccount, who, groups, clocks } = PROOF;
  const rowsOf = (id: string) => groups.find((g) => g.id === id)?.rows ?? [];
  return (
    <main className="wide proof-page">
      <header className="page-hero">
        <h1>{run.steps} steps. <em>{run.failed} failed.</em></h1>
        <p className="sub">{REFUSED_ATTEMPTS} attempts refused by the account. Each links to Basescan.</p>
        <p className="pf-facts">
          Run {run.at.slice(0, 16).replace('T', ' ')} UTC · Base Sepolia ({run.network.chainId}) · <code>@bloxchain/contracts {run.packages.contracts}</code>
          <br />
          Proof account <a href={proofAccount.link} target="_blank" rel="noreferrer"><code>{short(proofAccount.address)}</code> ↗</a>
          {' · '}Vault <a href={accounts.vault.link} target="_blank" rel="noreferrer"><code>{short(accounts.vault.address)}</code> ↗</a>
          {' · '}Spend <a href={accounts.spend.link} target="_blank" rel="noreferrer"><code>{short(accounts.spend.address)}</code> ↗</a>
        </p>
      </header>

      <section className="pf-sec" aria-labelledby="got-h">
        <h2 id="got-h">What got through</h2>
        <p className="lead">A listed payee, signed by the owner, is paid.</p>
        <StepTable id="allowed" rows={rowsOf('allowed')} bare />
      </section>

      <section className="pf-sec" aria-labelledby="ref-h">
        <h2 id="ref-h">What was refused</h2>
        <p className="lead">Every other way out, tried and refused.</p>
        <RefusedGrid big />
        {['refused', 'bypass', 'rules', 'guardian'].map((id) => <StepTable key={id} id={id} rows={rowsOf(id)} />)}
      </section>

      <section id="who" className="pf-sec" aria-labelledby="who-h">
        <h2 id="who-h">Who holds which key</h2>
        <p className="lead">No key alone can change the rules.</p>
        <KeysDiagram />
        <table className="pf-table pf-who-table">
          <thead><tr><th scope="col">Who</th><th scope="col">Holds</th><th scope="col">Can</th><th scope="col">Cannot</th></tr></thead>
          <tbody>
            {who.rows.map((r, i) => (
              <tr key={i}>
                <td><Md s={r[0] ?? ''} /><span className="pf-who">{plain(r[1] ?? '')}</span></td>
                <td><Md s={r[2] ?? ''} /></td>
                <td><Md s={r[3] ?? ''} /></td>
                <td><Md s={r[4] ?? ''} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="pf-note"><Md s={who.note} /></p>
      </section>

      <section id="clocks" className="pf-sec" aria-labelledby="clocks-h">
        <h2 id="clocks-h">Time-locked payments</h2>
        <p className="lead">Nothing moves until the lock ends and the owner approves.</p>
        <ClockTimeline clocks={clocks} />
        <table className="pf-table">
          <thead><tr><th scope="col">Request</th><th scope="col">Releases</th><th scope="col">Status (read live)</th><th scope="col"><span className="sr-only">Transactions</span></th></tr></thead>
          <tbody>
            {clocks.map((c) => (
              <tr key={c.txId} data-clock={c.clock}>
                <td>Clock {c.clock}: {c.what}<span className="pf-who">approve: {c.approveBy}</span></td>
                <td>{utc(c.releaseTime)}<span className="pf-who">{ist(c.releaseTime)}</span></td>
                <td><ClockStatus txId={c.txId} vault={accounts.vault.address} recorded={c.approval?.status} /></td>
                <td className="pf-tx">
                  <a href={c.requestLink} target="_blank" rel="noreferrer">request ↗</a>
                  {c.approval ? <> <a href={c.approval.link} target="_blank" rel="noreferrer">{c.approval.status.toLowerCase()} ↗</a></> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <StepTable id="cancel" rows={rowsOf('cancel')} />
      </section>

      <section className="pf-sec" aria-labelledby="setup-h">
        <h2 id="setup-h">How it was set up</h2>
        <p className="lead">Every setup transaction, and the contract-payee finding.</p>
        <StepTable id="other" rows={rowsOf('other')} bare />
      </section>
    </main>
  );
}
