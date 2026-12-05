import type { Metadata } from 'next';
import Link from 'next/link';
import { NETWORKS } from '@niyam/config';
import { ScanForm } from '../scan-form';
import { StepPops } from '../proof/step-pops';
import { PROOF } from '../proof-data';
import { short } from '../format';

export const metadata: Metadata = {
  title: 'Provision your own accounts',
  description: 'Mint a time-locked Vault and a fast Spend account from your own wallet, with the rules Niyam read from your history.',
};

type Fact = [string, string];
type Detail = { what: string; facts: Fact[] };

const STEPS: ({ t: string; d: string } & Detail)[] = [
  {
    t: 'Scan', d: 'Read an address’s history, or open an example.',
    what: 'Niyam reads the address’s on-chain history and proposes rules from it.',
    facts: [['Reads', 'past payments and contract calls'], ['You get', 'proposed rules as a reviewable diff'], ['Signs', 'nothing']],
  },
  {
    t: 'Review', d: 'Check every batch before anything is signed.',
    what: 'Every decoded call of both rule batches is on screen before you sign.',
    facts: [['Payees', 'from your history; untick any you don’t want'], ['Contracts', 'only if you tick them'], ['Signs', 'nothing yet']],
  },
  {
    t: 'Mint', d: 'Deploy a Vault and a Spend account from your own wallet.',
    what: 'Your wallet mints both accounts through the official Bloxchain BasicFactory, then signs their rule batches.',
    facts: [['Network', 'Base Sepolia'], ['Cost', '~16.2M gas, from a regular wallet'], ['Signs', 'you, from your own wallet']],
  },
];

const ACCOUNTS: Detail[] = [
  {
    what: 'Savings. Every payment waits one day and can be cancelled before it settles.',
    facts: [['Pays', 'listed payees only'], ['Time lock', 'one day on every payment'], ['Guardian', 'can take over after a one-day recovery lock; cannot spend'], ['Broadcaster', 'a human, on a second device']],
  },
  {
    what: 'Everyday payments. You sign, your own broadcaster submits, with no wait.',
    facts: [['Pays', 'listed payees only'], ['Time lock', 'none: the signed path'], ['Limit', 'no on-chain cap; the balance is the limit'], ['Broadcaster', 'your own relayer, with its own key']],
  },
];

/** The card a step or an account opens; placed and closed by StepPops. */
function Pop({ label, d }: { label: string; d: Detail }) {
  return (
    <div className="pop" role="dialog" aria-label={label}>
      <button type="button" className="pop-x" data-close aria-label="Close">×</button>
      <p className="pop-what">{d.what}</p>
      <dl>{d.facts.map(([k, v]) => [<dt key={`${k}-t`}>{k}</dt>, <dd key={`${k}-d`}>{v}</dd>])}</dl>
      <Link href="/proof">See it on /proof →</Link>
    </div>
  );
}

export default async function ProvisionPage({ searchParams }: { searchParams: Promise<{ address?: string; example?: string }> }) {
  const q = await searchParams;
  return (
    <main id="main" className="wide prov-layout">
      <div className="prov-main">
        <header className="page-hero">
          <p className="kicker" data-reveal>provision · Base Sepolia · your wallet, your keys</p>
          <h1 data-reveal style={{ ['--d' as string]: 1 }}>Put the rules <em>on your own accounts.</em></h1>
          <p className="sub" data-reveal style={{ ['--d' as string]: 2 }}>
            Not needed to evaluate Niyam; the deployed accounts are on <Link href="/proof">/proof</Link>.
          </p>
        </header>
        <div data-reveal style={{ ['--d' as string]: 3 }}>
          <ScanForm provision initialAddress={q.address ?? ''} initialExample={q.example}
            networks={Object.values(NETWORKS).map((n) => ({ key: n.key, name: n.name, explorer: n.explorer }))} />
        </div>
      </div>

      <aside className="prov-aside" aria-labelledby="prov-how">
        <div className="fig-head"><h2 id="prov-how">How it works</h2><p>Click a step or an account for the details.</p></div>
        <ol className="stepper">
          {STEPS.map((s, i) => (
            <li key={s.t} data-reveal style={{ ['--d' as string]: i + 1 }}>
              <details className="pop-host" name="prov">
                <summary>
                  <span className="step-n" aria-hidden>{'१२३'[i]}</span>
                  <div><strong>{s.t}</strong><p>{s.d}</p></div>
                </summary>
                <Pop label={`Step ${i + 1}: ${s.t}`} d={s} />
              </details>
            </li>
          ))}
        </ol>
        <div className="accounts" data-reveal style={{ ['--d' as string]: 4 }}>
          <div className="acct-card">
          <details className="pop-host" name="prov">
            <summary className="acct vault">
              <svg viewBox="0 0 48 48" aria-hidden="true"><rect x="8" y="20" width="32" height="22" rx="5" /><path d="M16 20 v-6 a8 8 0 0 1 16 0 v6" className="shackle" /><circle cx="24" cy="31" r="3" /></svg>
              <strong>Vault</strong><span>every payment waits one day; rule changes need two keys</span>
            </summary>
            <Pop label="Vault account" d={ACCOUNTS[0]!} />
          </details>
          <p className="acct-addr">Deployed Vault: <a href={PROOF.accounts.vault.link} target="_blank" rel="noreferrer" title={PROOF.accounts.vault.address}><code>{short(PROOF.accounts.vault.address)}</code> ↗</a></p>
          </div>
          <div className="acct-card">
          <details className="pop-host" name="prov">
            <summary className="acct spend">
              <svg viewBox="0 0 48 48" aria-hidden="true"><path d="M8 24 H34" /><path d="M28 16 l8 8 l-8 8" className="arrow" /><circle cx="40" cy="24" r="3" /></svg>
              <strong>Spend</strong><span>listed payees only</span>
            </summary>
            <Pop label="Spend account" d={ACCOUNTS[1]!} />
          </details>
          <p className="acct-addr">Deployed Spend: <a href={PROOF.accounts.spend.link} target="_blank" rel="noreferrer" title={PROOF.accounts.spend.address}><code>{short(PROOF.accounts.spend.address)}</code> ↗</a></p>
          </div>
        </div>
      </aside>
      <StepPops />
    </main>
  );
}
