import type { Metadata } from 'next';
import { PROOF, REFUSED_ATTEMPTS } from '../proof-data';
import { short, utc, ist } from '../format';
import { ClockStatus, ClockTimeline } from './clock-status';
import { Fortress, KeyMap, outcome, type Actor } from './diagrams';
import { StepPops } from './step-pops';
import { StepList } from './step-list';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Proof on Base Sepolia',
  description: 'Every on-chain proof step against the deployed Bloxchain accounts: what was tried, by whom, and where it ended.',
};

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
    <main className="wide proof-page">
      <StepPops />
      <header className="doc-head">
        <div>
          <p className="kicker">Proof · Base Sepolia (84532)</p>
          <h1>{run.steps} steps on-chain. <em>{run.failed} failed.</em></h1>
          <p className="sub">{REFUSED_ATTEMPTS} attempts refused by the account itself. Follow each one to where it ended.</p>
          <p className="fail-def" data-fail-def="">Failed = a test that didn’t behave as designed. A refused attack counts as a pass.</p>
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

      <section id="who" className="fig" aria-labelledby="who-h">
        <div className="fig-head"><h2 id="who-h"><span className="sec-n" aria-hidden>२</span>Who holds which key</h2><p>Every key alone is refused. Two keys together open it. Watch it try.</p></div>
        <KeyMap actors={actors} />
        <p className="more-link"><Link href="/how-it-works#keys">Who holds which key, and what each can’t do →</Link></p>
      </section>

      <section id="clocks" className="fig" aria-labelledby="clocks-h">
        <div className="fig-head"><h2 id="clocks-h"><span className="sec-n" aria-hidden>३</span>Time-locked clocks</h2><p>Requested on the deployed Vault; both approved after the one-day lock. <Link href="/how-it-works#timelock">How the wait works →</Link></p></div>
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

      <section className="fig" aria-labelledby="steps-h">
        <div className="fig-head"><h2 id="steps-h"><span className="sec-n" aria-hidden>४</span>Every step</h2><p>The result first; the error and raw data under Technical details.</p></div>
        <StepList groups={[...head, ...(other ? [other] : [])]} />
      </section>
    </main>
  );
}
