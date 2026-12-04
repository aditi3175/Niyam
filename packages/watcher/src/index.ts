/** ARCHITECTURE §6. Advisory only; recorded beside the on-chain TxRecord id, never instead of it. */
export interface Verdict {
  txId: string;
  decision: 'consistent' | 'unusual' | 'hazard';
  reasons: string[];
  recommend: 'release' | 'cancel';
}

/** Day 5 (ARCHITECTURE §12). */
export function judge(): Verdict {
  throw new Error('watcher: not implemented yet (Day 5)');
}
