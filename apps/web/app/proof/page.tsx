import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { PROOF, type ProofRow } from '../proof-data';
import { short, shorten, utc, ist } from '../format';
import { ClockStatus } from './clock-status';

export const metadata: Metadata = { title: 'Niyam — proof on Base Sepolia' };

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

function Row({ r }: { r: ProofRow }) {
  const refused = /^reverted/.test(r.actual);
  const pill = !r.ok ? <span className="pill info">info</span> : refused ? <span className="pill ok">refused ✓</span> : r.actual.startsWith('not run') ? <span className="pill info">not run</span> : <span className="pill ok">✓</span>;
  return (
    <li data-proof-row={r.id}>
      <p className="what">{pill}<code>{r.id}</code> · {shorten(r.what)}</p>
      <dl>
        <dt>Who</dt><dd>{shorten(r.who)}</dd>
        <dt>Expected</dt><dd>{shorten(r.expected)}</dd>
        <dt>Actual</dt><dd className="actual">{shorten(r.actual)}</dd>
        {r.link ? <><dt>Tx</dt><dd><a href={r.link} target="_blank" rel="noreferrer">Basescan ↗</a></dd></> : null}
      </dl>
    </li>
  );
}

export default function ProofPage() {
  const { run, accounts, proofAccount, who, groups, clocks } = PROOF;
  const head = groups.filter((g) => g.id !== 'other');
  const other = groups.find((g) => g.id === 'other');
  return (
    <main>
      <h1>Proof</h1>
      <p className="lede">Every on-chain result, decoded, with its Basescan link. Base Sepolia (84532), official Bloxchain contracts.</p>
      <p className="muted small">
        Generated from the committed evidence ({PROOF.sources.length} files in <code>docs/onchain</code> and the README), not typed by hand.
        Proof run {run.at.slice(0, 16).replace('T', ' ')} UTC: {run.steps} steps, {run.failed} failed, <code>@bloxchain/sdk {run.packages.sdk}</code>,{' '}
        <code>@bloxchain/contracts {run.packages.contracts}</code>. Proof account{' '}
        <a href={proofAccount.link} target="_blank" rel="noreferrer"><code>{short(proofAccount.address)}</code></a>; deployed Vault{' '}
        <a href={accounts.vault.link} target="_blank" rel="noreferrer"><code>{short(accounts.vault.address)}</code></a> and Spend{' '}
        <a href={accounts.spend.link} target="_blank" rel="noreferrer"><code>{short(accounts.spend.address)}</code></a>.
      </p>

      <section aria-labelledby="who-h">
        <h2 id="who-h">Who holds what</h2>
        <div className="table-wrap">
          <table className="who-table">
            <thead><tr>{who.header.map((h) => <th key={h}><Md s={h} /></th>)}</tr></thead>
            <tbody>{who.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} data-label={who.header[j]}><Md s={c} /></td>)}</tr>)}</tbody>
          </table>
        </div>
        <p className="small"><Md s={who.note} /></p>
      </section>

      <nav className="small muted" aria-label="Sections">
        {[...head.map((g) => [g.id, g.title] as const), ['clocks', 'Time-locked clocks'] as const].map(([id, t], i) => <span key={id}>{i ? ' · ' : ''}<a href={`#${id}`}>{t}</a></span>)}
      </nav>

      {head.map((g) => (
        <section key={g.id} id={g.id} className="proof-group" aria-labelledby={`${g.id}-h`}>
          <h2 id={`${g.id}-h`}>{g.title} <span className="muted small">({g.rows.length})</span></h2>
          <p className="muted small">{g.note}</p>
          <ul className="proof-rows">{g.rows.map((r) => <Row key={r.id} r={r} />)}</ul>
        </section>
      ))}

      <section id="clocks" className="proof-group" aria-labelledby="clocks-h">
        <h2 id="clocks-h">Time-locked clocks</h2>
        <p className="muted small">Requested on the deployed Vault; each waits one day. Status is read live from Base Sepolia.</p>
        <ul className="proof-rows">{clocks.map((c) => (
          <li key={c.txId} data-clock={c.clock}>
            <p className="what">Clock {c.clock} · txId {c.txId} · {c.what}</p>
            <dl>
              <dt>Status</dt><dd><ClockStatus txId={c.txId} vault={accounts.vault.address} recorded={c.approval?.status} /></dd>
              <dt>Release</dt><dd>{utc(c.releaseTime)} · {ist(c.releaseTime)}</dd>
              <dt>Approve</dt><dd>{c.approveBy}</dd>
              <dt>Request</dt><dd><a href={c.requestLink} target="_blank" rel="noreferrer">Basescan ↗</a></dd>
              {c.approval ? <><dt>Approval</dt><dd>{c.approval.status} by {c.approval.by} · <a href={c.approval.link} target="_blank" rel="noreferrer">Basescan ↗</a></dd></> : null}
            </dl>
          </li>
        ))}</ul>
      </section>

      {other ? (
        <section id="other" className="proof-group">
          <details>
            <summary><h2 style={{ display: 'inline' }}>{other.title}</h2> <span className="muted small">({other.rows.length})</span></summary>
            <p className="muted small">{other.note}</p>
            <ul className="proof-rows">{other.rows.map((r) => <Row key={r.id} r={r} />)}</ul>
          </details>
        </section>
      ) : null}
    </main>
  );
}
