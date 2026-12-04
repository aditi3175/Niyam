import type { Address, Hex } from '@niyam/config';
export type { History } from '@niyam/reader';

/**
 * ARCHITECTURE §5.1, amended by docs/ENFORCEMENT_FINDINGS.md: there is no on-chain amount
 * cap, so `cap` is advisory (watcher-level) only and never lands in a batch.
 */
export interface Rule {
  kind: 'payee' | 'target' | 'cap' | 'timelock' | 'role' | 'revoke';
  subject: Address;
  selector?: Hex;
  evidence: {
    occurrences: number;
    firstSeen: number;
    lastSeen: number;
    totalValue?: string;
    sampleTxs: Hex[];
  };
  confidence: 'strong' | 'weak';
  rationale: string;
}

export interface Rulebook {
  subject: Address;
  payees: Rule[];
  targets: Rule[];
  risks: Rule[];
  hazards: { a: Address; b: Address; reason: string }[];
  shape: { vaultTimeLockSec: number; note: string };
}

/** Day 1 (ARCHITECTURE §12). */
export function authorRulebook(): Rulebook {
  throw new Error('author: not implemented yet (Day 1)');
}
