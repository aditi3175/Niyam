/**
 * The single source of network and contract configuration for Niyam.
 *
 * Addresses: official Bloxchain catalog `createx-v1.1.0`, read from
 * `@bloxchain/contracts@2.0.0/official-deployed-addresses.json` (file `updated: 2026-12-02`).
 * CreateX deploys them to the same address on every supported network (ARCHITECTURE §3.1).
 *
 * Do not edit an address here by hand. If the catalog changes, `pnpm freshness` fails;
 * re-read the catalog, update this file, and re-run it.
 */

export type Address = `0x${string}`;
export type Hex = `0x${string}`;

/** Exact package pins (ARCHITECTURE §3.2). Must equal the `catalog:` in pnpm-workspace.yaml. */
export const PINNED_PACKAGES = {
  '@bloxchain/sdk': '2.0.2',
  '@bloxchain/contracts': '2.0.0',
} as const;

export const CATALOG_ID = 'createx-v1.1.0' as const;

/** The six official contracts of the catalog. Identical on every supported network. */
export const BLOXCHAIN_CONTRACTS = {
  EngineBlox: '0x3500b5a7b73d691b32cec7bb7346dc16e78808a3',
  SecureOwnableDefinitions: '0x45daf8a1ad56f9d6095df38e562dddcdbc2652e7',
  RuntimeRBACDefinitions: '0xebf95ea80e5a5576f49b1458babbe5694e01c895',
  GuardControllerDefinitions: '0xc3978841885f8c6f7b408b7264c63842d66d0b2c',
  BasicAccount: '0xcd82b509a099b69e612ebc8c20bbe9f900b17402',
  BasicFactory: '0xd0b7fb73518a6f02a06213c909ecb9f410c48da8',
} as const satisfies Record<string, Address>;

export type BloxchainContract = keyof typeof BLOXCHAIN_CONTRACTS;

/**
 * Runtime-bytecode fingerprints, measured with `eth_getCode` on 2026-12-04 against both
 * Base networks (identical on both). Sizes match ARCHITECTURE §3.1. `pnpm freshness`
 * fails if live code differs from these.
 */
export const CODE_FINGERPRINTS = {
  BasicFactory: {
    bytes: 1_919,
    keccak256: '0x3823949c8494f7ca4fba953bbd199c4c3f2c4284ebf0de5d519857a07c121a8c',
  },
  BasicAccount: {
    bytes: 21_053,
    keccak256: '0xbc19cb62a87e3377559bf79e909d8e3e71d6e2621de1df57fe4e4a01e7e9adfd',
  },
  EngineBlox: {
    bytes: 24_516,
    keccak256: '0x417a57b54862fbe843a73d6114e0517f84db602477d6dfa4e42209d1e97bf7c1',
  },
} as const satisfies Partial<Record<BloxchainContract, { bytes: number; keccak256: Hex }>>;

export type NetworkKey = 'base' | 'base-sepolia';

export interface NetworkConfig {
  /** Key used in the official catalog's `networks` table. */
  key: NetworkKey;
  chainId: number;
  name: string;
  /** Public RPC used for reads and the freshness gate. Override with NIYAM_RPC_<CHAINID>. */
  rpcUrl: string;
  explorer: string;
  /** What Niyam uses this network for (ARCHITECTURE §3.1). */
  role: 'demo' | 'build';
  contracts: typeof BLOXCHAIN_CONTRACTS;
}

export const NETWORKS: Record<NetworkKey, NetworkConfig> = {
  base: {
    key: 'base',
    chainId: 8453,
    name: 'Base',
    rpcUrl: 'https://base-rpc.publicnode.com',
    explorer: 'https://basescan.org',
    role: 'demo',
    contracts: BLOXCHAIN_CONTRACTS,
  },
  'base-sepolia': {
    key: 'base-sepolia',
    chainId: 84532,
    name: 'Base Sepolia',
    rpcUrl: 'https://base-sepolia-rpc.publicnode.com',
    explorer: 'https://sepolia.basescan.org',
    role: 'build',
    contracts: BLOXCHAIN_CONTRACTS,
  },
};

export const SUPPORTED_CHAIN_IDS = [8453, 84532] as const;
export type SupportedChainId = (typeof SUPPORTED_CHAIN_IDS)[number];

export function networkByChainId(chainId: number): NetworkConfig {
  const n = Object.values(NETWORKS).find((x) => x.chainId === chainId);
  if (!n) throw new Error(`Niyam does not support chain ${chainId}`);
  return n;
}

export function rpcUrl(n: NetworkConfig): string {
  const override = typeof process !== 'undefined' ? process.env[`NIYAM_RPC_${n.chainId}`] : undefined;
  return override || n.rpcUrl;
}

export const txUrl = (n: NetworkConfig, hash: Hex) => `${n.explorer}/tx/${hash}`;
export const addressUrl = (n: NetworkConfig, a: Address) => `${n.explorer}/address/${a}`;

/** ARCHITECTURE §3.3 / invariant 7: the Vault's time lock is never below one day. */
export const VAULT_MIN_TIMELOCK_SEC = 86_400;
