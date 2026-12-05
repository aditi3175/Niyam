import type { Metadata } from 'next';
import Link from 'next/link';
import { NETWORKS } from '@niyam/config';
import { ScanForm } from '../scan-form';
import { StepPops } from '../proof/step-pops';
import { AccountCards } from '../account-cards';
import { GasEstimate } from './gas-estimate';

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
    facts: [['Network', 'Base Sepolia'], ['Cost', 'gas estimate below, from a regular wallet'], ['Signs', 'you, from your own wallet']],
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
    <main className="wide prov-layout">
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
        <div className="prov-block" id="accounts" data-reveal style={{ ['--d' as string]: 4 }}>
          <h2>Two accounts</h2>
          <AccountCards />
          <p className="more-link"><Link href="/how-it-works#keys">Who holds which key →</Link></p>
        </div>
        <div className="prov-block" data-before-start="">
          <h2>Before you start</h2>
          <ul className="before">
            <li>A browser wallet: it becomes the owner of both accounts</li>
            <li>Base Sepolia test ETH in that wallet</li>
            <li>Three addresses: a Vault broadcaster, a Spend relayer, a guardian</li>
          </ul>
        </div>
        <div className="prov-block"><GasEstimate /></div>
        <p className="muted small" data-if-fails="">If a step fails, its error is shown and you can retry it. Finished steps stay saved in this tab, even after a reload.</p>
      </aside>
      <StepPops />
    </main>
  );
}
