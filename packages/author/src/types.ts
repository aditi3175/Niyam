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
  /** Payee only: what the subject paid this address in, with counts. Only ETH is enforced (niyamPay). */
  assets?: PaidAsset[];
  /** Payee only: look-alikes of this address planted in the history (zero subject-signed interactions). */
  planted?: { address: Address; firstSeen: number; tx: Hex }[];
  /** In the default proposal. Never true for a weak rule (§5.3) or one with fewer than 2 occurrences (§8 inv. 3). */
  included: boolean;
  /** Computed reasons, e.g. why a rule is weak. Shown beside the rationale. */
  reasons: string[];
  rationale: string;
  rationaleSource: 'template' | 'model';
}

export interface PaidAsset {
  /** 'ETH' or the token contract. */
  asset: 'ETH' | Address;
  /** Token symbol as the token reports it: attacker-controlled, display only. */
  symbol?: string;
  count: number;
  totalValue: string;
}

/** What the subject itself signed toward one side of a look-alike pair. */
export interface SignedSide {
  /** Outbound payments (ETH or tokens, value > 0) in transactions the subject sent. */
  payments: number;
  /** Any subject-signed interaction: payments, zero-value transfers, calls, allowances. */
  interactions: number;
  /** ETH paid, in wei. */
  paidWei: string;
  firstSeen: number;
  firstTx: Hex;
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
  /**
   * planted: one side was paid ≥2 times by the subject, the other has no subject-signed interaction at all
   * (it arrived by spoof). The genuine side may stay a strong payee; the poison is never proposed.
   * paid-both: the subject signed payments to both sides: it may already have paid a look-alike. Both weak.
   * unclear: anything else. Both weak.
   */
  verdict: 'planted' | 'paid-both' | 'unclear';
  genuine?: Address;
  poison?: Address;
  /** paid-both: the side that first appeared later in the history, the likelier imitation. */
  suspect?: Address;
  signed: Record<Address, SignedSide>;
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
  /** Loud warnings for the top of the page, e.g. "you may have paid a look-alike". */
  alerts: string[];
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
