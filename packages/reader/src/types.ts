import type { Address, Hex, NetworkKey } from '@niyam/config';

/** What a counterparty is, from `eth_getCode` at the scan's tip block. Payees must be plain EOAs. */
export type AccountKind = 'eoa' | 'contract' | 'delegated-eoa';

/** A native-ETH or ERC-20 movement into or out of the subject. */
export interface Transfer {
  kind: 'native' | 'erc20';
  direction: 'in' | 'out' | 'self';
  hash: Hex;
  blockNumber: number;
  /** Unix seconds. */
  timestamp: number;
  from: Address;
  to: Address;
  /** Integer, base units (wei for native). Zero-value transfers are kept: poisoning shows up as these. */
  value: string;
  /** ERC-20 contract, for `erc20`. */
  token?: Address;
  /** As emitted by the token contract. Attacker-controlled for spoof tokens: display only, never sent to the model. */
  tokenSymbol?: string;
  tokenDecimals?: number;
  /**
   * True when the subject signed the transaction this transfer came from. An outbound ERC-20 transfer
   * the subject did not sign (e.g. a zero-value `transferFrom` spoof) is false.
   */
  initiatedBySubject: boolean;
}

/** A top-level transaction the subject sent to a contract. */
export interface Call {
  hash: Hex;
  blockNumber: number;
  timestamp: number;
  to: Address;
  /** First 4 bytes of calldata, or '0x' for a plain value send. */
  selector: Hex;
  value: string;
  success: boolean;
}

/** A live ERC-20 allowance, confirmed with `allowance()` at the tip block. Only non-zero ones are kept. */
export interface Approval {
  token: Address;
  tokenSymbol?: string;
  spender: Address;
  allowance: string;
  unlimited: boolean;
  lastApprovalBlock: number;
  lastApprovalTime: number;
  lastApprovalTx: Hex;
}

export interface CoverageGap {
  source: 'transfers' | 'approvals' | 'calls' | 'nonce';
  fromBlock: number;
  toBlock: number;
  reason: string;
}

export interface Coverage {
  fromBlock: number;
  toBlock: number;
  /** False if any gap exists. A history that is not complete must not produce a batch (ARCHITECTURE §9). */
  complete: boolean;
  gaps: CoverageGap[];
  /** Known provider limits that are not gaps in what was asked for, stated so the UI can show them. */
  notes: string[];
  /** Where approval candidates came from: a full Approval-log scan, or (free tier) the subject's receipts. */
  approvalSource?: 'logs' | 'receipts';
}

export interface History {
  subject: Address;
  subjectKind: AccountKind;
  network: NetworkKey;
  chainId: number;
  provider: 'alchemy';
  fetchedAt: string;
  tipBlock: number;
  balanceWei: string;
  /** `eth_getTransactionCount` at the tip: for an EOA, the number of transactions it has sent. */
  nonce: number;
  transfers: Transfer[];
  calls: Call[];
  approvals: Approval[];
  /** Every address that appears in the history (other than the subject), with its kind. */
  counterparties: Record<Address, AccountKind>;
  coverage: Coverage;
}

/** Thrown when the history cannot be read at all, or would be silently partial. Never caught into a partial result. */
export class CoverageError extends Error {
  /** Set when the scan was refused up front because its estimated size cannot finish in the time allowed. */
  tooLarge?: { estimatedCalls: number };
  constructor(message: string, readonly gaps: CoverageGap[] = []) {
    super(message);
    this.name = 'CoverageError';
  }
}
