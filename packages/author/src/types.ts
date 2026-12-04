import type { Address, Hex, NetworkKey } from '@niyam/config';
import type { AccountKind, Coverage } from '@niyam/reader';

export const COUNTERPARTY_LABELS = ['exchange', 'dex-router', 'bridge', 'individual', 'unknown'] as const;
export type CounterpartyLabel = (typeof COUNTERPARTY_LABELS)[number];

/**
 * ARCHITECTURE §5.1, amended by docs/ENFORCEMENT_FINDINGS.md. Every number in `evidence` is computed from the
 * history; the model writes only `rationale` (and only when it contains no digits).
 * `cap` is advisory (watcher-level) only and never lands in a batch.
 */
export interface Rule {
  id: string;
  kind: 'payee' | 'target' | 'cap' | 'timelock' | 'role' | 'revoke';
  subject: Address;
  subjectKind?: AccountKind;
  selector?: Hex;
  /** For `revoke`: the token whose allowance is proposed for revocation. */
  token?: Address;
  evidence: {
    occurrences: number;
    firstSeen: number;
    lastSeen: number;
    totalValue?: string;
    sampleTxs: Hex[];
  };
  confidence: 'strong' | 'weak';
  /** In the default proposal. Never true for a weak rule (§5.3) or one with fewer than 2 occurrences (§8 inv. 3). */
  included: boolean;
  /** Computed reasons, e.g. why a rule is weak. Shown beside the rationale. */
  reasons: string[];
  rationale: string;
  rationaleSource: 'template' | 'model';
}

export interface Hazard {
  a: Address;
  b: Address;
  sharedPrefix: number;
  sharedSuffix: number;
  /** high: shared prefix + suffix ≥ 7 characters (the vanity-address poisoning pattern); low: otherwise. */
  severity: 'high' | 'low';
  /** How each address appears in the history, e.g. "paid 3× in ETH", "sent a zero-value token transfer". */
  roles: Record<Address, string[]>;
}

/** Shown, never enforced: Niyam governs native ETH only (ENFORCEMENT_FINDINGS Q1). */
export interface Risk {
  id: string;
  kind: 'approval' | 'erc20-outflow' | 'native-to-contract' | 'token-call';
  subject: Address;
  token?: Address;
  tokenSymbol?: string;
  /** Approval only. */
  allowance?: string;
  unlimited?: boolean;
  stale?: boolean;
  evidence: Rule['evidence'];
  detail: string;
}

export interface Shape {
  balanceWei: string;
  spendFloatWei: string;
  vaultWei: string;
  vaultTimeLockSec: number;
  basis: string;
}

export interface CounterpartyInfo {
  address: Address;
  kind: AccountKind;
  interactions: number;
  roles: string[];
  label?: CounterpartyLabel;
}

export interface Rulebook {
  version: 1;
  subject: Address;
  network: NetworkKey;
  chainId: number;
  tipBlock: number;
  generatedAt: string;
  coverage: Coverage;
  /** Non-empty means no batch may be generated from this rulebook (ARCHITECTURE §9). */
  blocked: string[];
  payees: Rule[];
  targets: Rule[];
  /** Advisory only: the cap (watcher flag) and the Vault time lock. Never encoded as a limit. */
  advisory: Rule[];
  revokes: Rule[];
  risks: Risk[];
  hazards: Hazard[];
  shape: Shape;
  counterparties: CounterpartyInfo[];
  stats: { paidOnce: number; transfers: number; calls: number; approvals: number };
  model: { used: boolean; model?: string; note: string };
}
