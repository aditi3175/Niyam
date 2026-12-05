import type { Metadata } from 'next';
import Link from 'next/link';
import { PROOF } from '../proof-data';
import { AccountCards } from '../account-cards';

const DESCRIPTION = 'How Niyam works: it reads your payment history, lists who you pay, and your account refuses everything else.';

export const metadata: Metadata = {
  title: 'How it works',
  description: DESCRIPTION,
  openGraph: { title: 'How Niyam works', description: DESCRIPTION },
  twitter: { card: 'summary_large_image', title: 'How Niyam works', description: DESCRIPTION },
};

const rows = new Map(PROOF.groups.flatMap((g) => g.rows).map((r) => [r.id, r]));
/** A proof step: its /proof anchor and its Basescan tx, both from proof-data. */
function Proved({ ids }: { ids: string[] }) {
  return (
    <span className="proved">
      {ids.map((id) => {
        const r = rows.get(id);
        if (!r) throw new Error(`proof step ${id} missing from proof-data`);
        return (
          <span key={id} data-proof-step={id}>
            <Link href={`/proof#step-${id}`}>{id}</Link>
            {r.link ? <> <a href={r.link} target="_blank" rel="noreferrer" aria-label={`Step ${id} on Basescan`}>tx ↗</a></> : null}
          </span>
        );
      })}
    </span>
  );
}

const STEPS = [
  { t: 'Read your history', d: 'Every payment the address ever sent.', art: (
    <>
      {[0, 1, 2, 3].map((i) => <rect key={i} x="18" y={18 + i * 22} width={i === 2 ? 70 : 96} height="10" rx="5" className="ln" />)}
      <circle cx="112" cy="70" r="20" className="lens" />
      <path d="M126 84 l18 18" className="lens" />
    </>) },
  { t: 'List who you pay', d: 'Payees you paid more than once.', art: (
    <>
      {[0, 1, 2].map((i) => (
        <g key={i}>
          <rect x="18" y={20 + i * 30} width="104" height="20" rx="6" className="ln" />
          <path d={`M132 ${30 + i * 30} l6 6 l12 -12`} className="tick" />
        </g>
      ))}
    </>) },
  { t: 'Refuse everything else', d: 'Even with your own signature.', art: (
    <>
      <path d="M80 14 l46 16 v30 c0 28 -20 44 -46 54 c-26 -10 -46 -26 -46 -54 v-30 z" className="shield" />
      <path d="M66 62 l10 10 l20 -22" className="tick" />
      <path d="M152 92 l-18 -14 M152 78 l-18 14" className="cross" />
    </>) },
];

const KEYS: { name: string; role: string; does: string }[] = [
  { name: 'Owner', role: 'you', does: 'signs, approves' },
  { name: 'Broadcaster', role: 'second device or your relayer', does: 'submits; can’t sign for the owner' },
  { name: 'Guardian', role: 'someone you trust', does: 'recovery; never spends' },
  { name: 'Niyam', role: 'software', does: 'reads history, proposes rules; holds no key' },
];

export default function HowItWorks() {
  const c1 = PROOF.clocks.find((c) => c.clock === 1)!;
  const c2 = PROOF.clocks.find((c) => c.clock === 2)!;
  const cancel = PROOF.groups.find((g) => g.id === 'cancel')?.rows.find((r) => r.id === 'cancel-5');
  const day = (s: number) => new Date(s * 1000 + 5.5 * 3_600_000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const requested = c1.releaseTime - 86_400;
  const approved = c1.approval ? Date.parse(c1.approval.at) / 1000 : null;
  return (
    <main className="wide how-page">
      <header className="page-hero">
        <p className="kicker">How it works</p>
        <h1>Your history becomes <em>your rules.</em></h1>
        <p className="sub">Three steps, two accounts, four keys.</p>
      </header>

      <section id="steps" className="fig" aria-labelledby="steps-h">
        <div className="fig-head"><h2 id="steps-h"><span className="sec-n" aria-hidden>१</span>Three steps</h2></div>
        <ol className="how-steps">
          {STEPS.map((s, i) => (
            <li key={s.t}>
              <svg viewBox="0 0 160 120" aria-hidden="true">{s.art}</svg>
              <strong><span className="n">{i + 1}</span>{s.t}</strong>
              <p>{s.d}</p>
            </li>
          ))}
        </ol>
      </section>

      <section id="accounts" className="fig" aria-labelledby="accounts-h">
        <div className="fig-head"><h2 id="accounts-h"><span className="sec-n" aria-hidden>२</span>Two accounts</h2><p>Same payee list, different speed.</p></div>
        <AccountCards />
      </section>

      <section id="keys" className="fig" aria-labelledby="keys-h">
        <div className="fig-head"><h2 id="keys-h"><span className="sec-n" aria-hidden>३</span>Who holds which key</h2><p>Each “can’t” was tried on-chain and refused.</p></div>
        <div className="key-cards">
          {KEYS.map((k) => (
            <article key={k.name} className={`key-card${k.name === 'Niyam' ? ' none' : ''}`}>
              <h3>{k.name}</h3>
              <p className="who">{k.role}</p>
              <p>{k.does}</p>
            </article>
          ))}
        </div>
        <div className="table-wrap">
          <table className="can-table">
            <thead><tr><th scope="col">Key</th><th scope="col">Can</th><th scope="col">Can’t (proof)</th></tr></thead>
            <tbody>
              <tr><th scope="row">Owner</th><td>sign payments; approve or cancel a waiting Vault payment</td><td>change the rules alone <Proved ids={['3g']} /></td></tr>
              <tr><th scope="row">Broadcaster</th><td>submit what the owner signed</td><td>sign for the owner <Proved ids={['3h-1', '3h-2', '3h-3']} /></td></tr>
              <tr><th scope="row">Guardian</th><td>take over the Vault after the one-day wait</td><td>spend <Proved ids={['3e-1', '3e-2']} />; change the rules <Proved ids={['3i-1', '3i-2']} /></td></tr>
              <tr><th scope="row">Niyam</th><td>read history; propose rules</td><td>sign or send anything: it holds no key and no role</td></tr>
            </tbody>
          </table>
        </div>
      </section>

      <section id="timelock" className="fig" aria-labelledby="timelock-h">
        <div className="fig-head"><h2 id="timelock-h"><span className="sec-n" aria-hidden>४</span>The one-day wait</h2><p>A real Vault payment, clock 1.</p></div>
        <ol className="wait-line">
          <li><strong>Requested</strong><span>{day(requested)}</span><a href={c1.requestLink} target="_blank" rel="noreferrer">request tx ↗</a></li>
          <li className="wait"><strong>One-day wait</strong><span>nothing can move</span></li>
          <li><strong>Owner approves</strong><span>{approved ? day(approved) : 'after release'}</span>
            {c1.approval ? <a href={c1.approval.link} target="_blank" rel="noreferrer">approval tx ↗</a> : null}
            {cancel?.link ? <small>or cancels: <a href={cancel.link} target="_blank" rel="noreferrer">cancel tx ↗</a></small> : null}
          </li>
          <li className="done"><strong>Released</strong><span>to the listed payee</span></li>
        </ol>
        {c2.approval ? <p className="muted small">Guardian recovery waits the same day: <a href={c2.requestLink} target="_blank" rel="noreferrer">request ↗</a> · <a href={c2.approval.link} target="_blank" rel="noreferrer">approved ↗</a></p> : null}
      </section>

      <section id="covers" className="fig" aria-labelledby="covers-h">
        <div className="fig-head"><h2 id="covers-h"><span className="sec-n" aria-hidden>५</span>What Niyam covers</h2></div>
        <ul className="covers">
          <li className="yes"><i aria-hidden>✓</i>ETH payments, enforced on-chain by your Niyam accounts.</li>
          <li className="no"><i aria-hidden>✕</i>Token (ERC-20) payments: not enforced; shown as risks only.</li>
          <li className="info"><i aria-hidden>i</i>Scans read Base mainnet history. The accounts that enforce rules are on Base Sepolia (testnet). An existing wallet is not protected.</li>
        </ul>
      </section>

      <section className="how-end" aria-label="Next">
        <Link className="btn primary" href="/">Scan an address</Link>
        <Link className="btn" href="/proof">See the proof</Link>
      </section>
    </main>
  );
}
