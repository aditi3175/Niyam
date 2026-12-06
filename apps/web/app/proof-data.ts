/** Typed view of proof-data.json, generated from docs/onchain by scripts/build-proof-data.ts (`pnpm proof-data`). */
import raw from './proof-data.json';

export type ProofRow = { id: string; what: string; who: string; expected: string; actual: string; ok: boolean; link?: string; source: string };
export type ProofGroup = { id: string; title: string; note: string; rows: ProofRow[] };
export type Clock = {
  clock: number; txId: string; what: string; releaseTime: number; requestLink: string; approveBy: string; source: string;
  approval: { status: string; link: string; by: string; at: string } | null;
};
export type HeroCard = { title: string; result: string; link: string; sender?: string };
/** One recorded on-chain run (docs/onchain): its own steps, failures and refusals. */
export type Run = { id: string; name: string; at: string; file: string; steps: number; failed: number; refused: number };
export interface ProofData {
  /** Every recorded run, oldest first; `totals` adds them up. Home and the /proof headline show the totals. */
  runs: Run[];
  totals: { runs: number; steps: number; failed: number; refused: number };
  sources: string[];
  run: { at: string; packages: { sdk: string; contracts: string }; network: { key: string; chainId: number; explorer: string }; steps: number; failed: number };
  proofAccount: { address: string; link: string; roles: Record<string, string>; payee: string; lookalike: string };
  accounts: Record<'vault' | 'spend', { address: string; link: string; mintLink: string; payees: number }>;
  roles: Record<string, string>;
  who: { header: string[]; rows: string[][]; note: string };
  hero: { allowed: HeroCard; refused: HeroCard; rules: HeroCard };
  groups: ProofGroup[];
  clocks: Clock[];
  /** A governed agent (ENFORCEMENT_FINDINGS §10): requester-only role on its own Vault. */
  agent: {
    source: string; account: { address: string; link: string; mintHash: string; mintLink: string }; agent: string;
    role: { name: string; hash: string; grants: string };
    setup: ProofRow[]; rows: ProofRow[];
    clock: { txId: string; releaseTime: number; requestLink: string; approval: { status: string; link: string; by: string } | null };
  };
  /** The newest poisoning survey: how many active Base wallets were sampled, and how many had a look-alike pair. */
  survey: { file: string; subjects: number; withLookalikePair: number };
  /** The accounts minted from a browser wallet (ENFORCEMENT_FINDINGS §9), for /provision's wallet-free read-back. */
  browserRun: { file: string; at: string; owner: string; vault: { address: string; link: string; mintLink: string }; spend: { address: string; link: string; mintLink: string }; payees: string[] } | null;
}

export const PROOF = raw as unknown as ProofData;

/** "the proof run (2026-12-04) and the agent proof (2026-12-06)": every recorded run, by name and UTC date. */
export const RUNS_LINE = (() => {
  const parts = PROOF.runs.map((r) => `${r.name} (${r.at.slice(0, 10)})`);
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0] ?? '';
})();

/** Attempts the account itself refused (a revert), across every group but setup. Home and /proof both show this. */
export const REFUSED_ATTEMPTS = PROOF.groups
  .filter((g) => g.id !== 'other')
  .flatMap((g) => g.rows)
  .filter((r) => r.ok && !r.actual.startsWith('not run') && /^reverted/.test(r.actual)).length;
