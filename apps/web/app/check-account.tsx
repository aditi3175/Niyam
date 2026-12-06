'use client';

import { useState } from 'react';
import { isAddress } from 'viem';
import { PROOF } from './proof-data';
import { short } from './format';

type Acct = 'vault' | 'spend';
export type Protection = {
  account: string; official: boolean; owner: string; broadcasters: string[]; recovery: string;
  timeLockPeriodSec: bigint; payees: string[]; forbidden: string[]; protected: boolean;
};

const NAME: Record<Acct, string> = { vault: 'Vault', spend: 'Spend' };
const run = PROOF.browserRun;

/** The verdict in plain words: what a reader needs to see, from the chain's answer. */
export function verdictLines(p: Protection): { ok: boolean; lines: string[] } {
  const lines: string[] = [];
  lines.push(p.official ? 'Minted by the official Bloxchain BasicFactory.' : 'Not minted by the official Bloxchain BasicFactory.');
  lines.push(p.forbidden.length
    ? `A role holds ${p.forbidden.join(', ')}: funds could leave another way.`
    : 'No role holds native transfer, transfer, transferFrom or approve.');
  lines.push(p.payees.length ? `It pays ETH only to ${p.payees.map(short).join(', ')}.` : 'It pays ETH to no one yet: no payee is on its rulebook.');
  const days = Number(p.timeLockPeriodSec) / 86_400;
  lines.push(`Time lock: ${Number.isInteger(days) ? `${days} day${days === 1 ? '' : 's'}` : `${p.timeLockPeriodSec} s`}. Owner ${short(p.owner)}, broadcaster ${p.broadcasters.map(short).join(', ') || 'none'}, guardian ${short(p.recovery)}.`);
  return { ok: p.protected, lines };
}

/** The chain's error, in plain words. */
function readError(e: unknown): string {
  const m = String((e as Error)?.message ?? e);
  if (/returned no data|reverted/.test(m)) return 'That address is not a Bloxchain account on Base Sepolia.';
  return `The read failed: ${m.split('\n')[0]}`;
}

/**
 * Wallet-free: paste a Vault and a Spend address and read them back from the public Base Sepolia RPC, with the same
 * check the provisioning flow runs. Prefilled with the accounts minted from a browser wallet (ENFORCEMENT_FINDINGS §9).
 */
export function CheckAccounts() {
  const [addr, setAddr] = useState<Record<Acct, string>>({ vault: run?.vault.address ?? '', spend: run?.spend.address ?? '' });
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState<Partial<Record<Acct, { ok: boolean; lines: string[] } | { error: string }>>>({});

  const readBack = async () => {
    setBusy(true); setOut({});
    try {
      // the chain code loads only when asked
      const [{ createPublicClient, http }, { baseSepolia }, { NETWORKS, rpcUrl }, { readProtection }] =
        await Promise.all([import('viem'), import('viem/chains'), import('@niyam/config'), import('@niyam/chain')]);
      const net = NETWORKS['base-sepolia'];
      const pub = createPublicClient({ chain: baseSepolia, transport: http(rpcUrl(net)) });
      const next: typeof out = {};
      for (const k of ['vault', 'spend'] as const) {
        const a = addr[k].trim();
        if (!a) continue;
        if (!isAddress(a, { strict: false })) { next[k] = { error: 'That is not an address.' }; continue; }
        try { next[k] = verdictLines(await readProtection(pub as any, baseSepolia, net, a as `0x${string}`)); } catch (e) { next[k] = { error: readError(e) }; }
      }
      setOut(next);
    } finally { setBusy(false); }
  };

  return (
    <section className="check-accts" aria-labelledby="check-h">
      <h2 id="check-h">Check an account already provisioned</h2>
      <p className="muted">No wallet. Paste a Vault and a Spend address; the read-back runs on the public Base Sepolia RPC.</p>
      {run ? (
        <p className="small check-prefill">
          Prefilled: <a href="/proof">our run on {run.at.slice(0, 10)} →</a>{' '}
          Vault <a href={run.vault.link} target="_blank" rel="noreferrer" title={run.vault.address}><code>{short(run.vault.address)}</code></a>{' · '}
          Spend <a href={run.spend.link} target="_blank" rel="noreferrer" title={run.spend.address}><code>{short(run.spend.address)}</code></a>
        </p>
      ) : null}
      <div className="check-form">
        {(['vault', 'spend'] as const).map((k) => (
          <label key={k}>{NAME[k]}
            <input type="text" value={addr[k]} onChange={(e) => setAddr((s) => ({ ...s, [k]: e.target.value }))} placeholder="0x…" spellCheck={false} autoComplete="off" />
          </label>
        ))}
        <button type="button" className="primary" onClick={() => void readBack()} disabled={busy || !(addr.vault.trim() || addr.spend.trim())}>{busy ? 'Reading…' : 'Read back'}</button>
      </div>
      {(['vault', 'spend'] as const).map((k) => {
        const r = out[k];
        if (!r) return null;
        if ('error' in r) return <div key={k} className="error-box" role="alert"><p><strong>{NAME[k]}:</strong> {r.error}</p></div>;
        return (
          <div key={k} className={r.ok ? 'check-ok' : 'error-box'} role="status">
            <p><strong>{NAME[k]}: {r.ok ? 'Protected' : 'Not protected'}</strong></p>
            <ul>{r.lines.map((l) => <li key={l}>{l}</li>)}</ul>
          </div>
        );
      })}
    </section>
  );
}
