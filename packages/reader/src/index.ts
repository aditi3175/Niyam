import type { Address, Hex, NetworkKey } from '@niyam/config';

/** One outbound or inbound movement observed in the subject's history. */
export interface HistoryEvent {
  kind: 'native' | 'erc20' | 'approval' | 'call';
  hash: Hex;
  blockNumber: bigint;
  timestamp: number;
  from: Address;
  to: Address;
  /** Function selector for `call`, otherwise undefined. */
  selector?: Hex;
  /** Integer, base units. */
  value?: string;
  token?: Address;
}

export interface History {
  subject: Address;
  network: NetworkKey;
  events: HistoryEvent[];
  /** Block ranges actually covered. A gap blocks batch generation (ARCHITECTURE §9). */
  coverage: { fromBlock: bigint; toBlock: bigint }[];
}

/** Day 1 (ARCHITECTURE §12). */
export async function readHistory(_subject: Address, _network: NetworkKey): Promise<History> {
  throw new Error('reader: not implemented yet (Day 1)');
}
