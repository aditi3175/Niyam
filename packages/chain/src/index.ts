/**
 * Shared Bloxchain plumbing, lifted from scripts/onchain-proof.ts so the proof, scripts/provision.ts and the web
 * provisioning flow run the same code: build and sign a meta-transaction, submit a config batch, mint an account,
 * read the record outcome, read permissions back, decode a mined revert. Holds no key: every signature comes from a
 * `Signer` the caller supplies (a local key in scripts, the user's wallet in the browser).
 */
import { hashTypedData, keccak256, toBytes, zeroAddress, type Address, type Chain, type Hex, type PublicClient, type TransactionReceipt, type WalletClient } from 'viem';
import {
  BasicFactory,
  GuardController,
  RuntimeRBAC,
  TxAction,
  GUARD_CONTROLLER_FUNCTION_SELECTORS as GC,
  GUARD_CONTROLLER_OPERATION_TYPES as GC_OPS,
  RUNTIME_RBAC_FUNCTION_SELECTORS as RBAC,
  RUNTIME_RBAC_OPERATION_TYPES as RBAC_OPS,
  guardConfigBatchExecutionParams,
  roleConfigBatchExecutionParams,
  buildMetaTxTypedData,
  readInnerOutcomes,
  extractRevertData,
  decodeRevert,
  ALL_ERROR_ABI,
  type MetaTransaction,
} from '@bloxchain/sdk';
import { ROLES, FORBIDDEN_SELECTORS, NIYAM_PAY_SELECTOR, NIYAM_PAY_OPERATION, type EncodedBatch } from '@niyam/encoder';
import type { NetworkConfig } from '@niyam/config';

export { ROLES, NIYAM_PAY_SELECTOR, GC, GC_OPS, RBAC, RBAC_OPS, TxAction };
export const NIYAM_PAY_OP_TYPE = keccak256(toBytes(NIYAM_PAY_OPERATION));

/**
 * The mint's gas limit: 2^24 = 16,777,216, the per-transaction gas cap of EIP-7825, which Base Sepolia enforces. A mint
 * uses about 16.15M but needs about 16.6M *available* (the factory's nested init under EIP-150's 63/64 rule): with
 * 16.5M it reverts OperationFailed(). So the limit is the cap itself, set explicitly on every mint (scripts and the
 * /provision page alike), never left to a wallet's estimate plus padding.
 */
export const MINT_GAS_LIMIT = 16_777_216n;

/** Explicit gas limits (the proof's). Nothing here calls eth_estimateGas. */
export const GAS = {
  mint: MINT_GAS_LIMIT, // = the catalog sendWithGasLimit on capped networks
  fund: 100_000n,
  deploy: 200_000n,
  configBatch: 2_000_000n,
  pay: 800_000n,
  attempt: 800_000n,
  innerCall: 60_000n, // forwarded to the payee call inside the account
  innerConfig: 1_500_000n, // forwarded to executeGuardConfigBatch / executeRoleConfigBatch inside the account
  request: 600_000n, // a time-delay request (executeWithTimeLock / transferOwnershipRequest)
};
export const META_TTL_SEC = 1_800n;
export const SEND = { simulationMode: 'skip' as const };

/** Anything that can sign EIP-712 typed data for one address: a local account, or a browser wallet. */
export interface Signer { address: Address; signTypedData(typed: unknown): Promise<Hex> }
export const localSigner = (acct: { address: Address; signTypedData: (t: any) => Promise<Hex> }): Signer => ({ address: acct.address, signTypedData: (t) => acct.signTypedData(t as any) });
export const walletSigner = (wallet: WalletClient, address: Address): Signer => ({ address, signTypedData: (t) => wallet.signTypedData({ account: address, ...(t as any) }) });

/** The account a meta-transaction is for. */
export interface Ctx { pub: PublicClient; chain: Chain; net: NetworkConfig; account: Address; owner: Address }

export interface NewMeta {
  target: Address; value: bigint; selector: Hex; opType: Hex; handler: Hex; params?: Hex;
  /** Gas the account forwards to the inner call (TxParams.gasLimit). Default GAS.innerCall. */
  innerGas?: bigint;
  payment?: { recipient: Address; nativeTokenAmount: bigint; erc20TokenAddress: Address; erc20TokenAmount: bigint };
  /** generateUnsignedMetaTransactionForNew is a view and may itself reject odd inputs; build locally instead. */
  skipOnchainUnsigned?: boolean;
  /** Address written into params.signer and requester, if different from the signing key (forgery tests). */
  claimAs?: Address;
  /** Send with an empty signature instead of signing (missing-signature test). */
  noSignature?: boolean;
  /**
   * Sign for the signer's nonce + offset, so several batches can be signed at once and submitted in order later
   * (the nonce is per signer and strictly sequential: EngineBlox.sol:1804, 1849). The digest is then built only
   * locally from the typed data that is signed.
   */
  nonceOffset?: bigint;
  /** Signature lifetime. Default META_TTL_SEC. */
  ttlSec?: bigint;
}

/**
 * Build a request-and-approve meta-transaction with the account's own view, then sign it.
 * The digest is built locally from EIP-712 typed data (SDK buildMetaTxTypedData) and, when no payment is attached,
 * asserted equal to the digest the contract computed, so a modified payment is signed honestly rather than by
 * reusing the contract's digest for different data.
 */
export async function signMeta(ctx: Ctx, m: NewMeta, signer: Signer): Promise<MetaTransaction> {
  const gc = new GuardController(ctx.pub, undefined, ctx.account, ctx.chain, ctx.owner);
  const action = TxAction.SIGN_META_REQUEST_AND_APPROVE;
  const as = m.claimAs ?? signer.address;
  const mp = await gc.createMetaTxParams(ctx.account, m.handler, action, m.ttlSec ?? META_TTL_SEC, 0n, as);
  let meta: MetaTransaction;
  if (!m.skipOnchainUnsigned) {
    meta = await gc.generateUnsignedMetaTransactionForNew(as, m.target, m.value, m.innerGas ?? GAS.innerCall, m.opType, m.selector, m.params ?? '0x', mp);
  } else {
    meta = {
      txRecord: {
        txId: 0n, releaseTime: 0n, status: 1,
        params: { requester: as, target: m.target, value: m.value, gasLimit: m.innerGas ?? GAS.innerCall, operationType: m.opType, executionSelector: m.selector, executionParams: m.params ?? '0x' },
        message: `0x${'0'.repeat(64)}`, resultHash: `0x${'0'.repeat(64)}`,
        payment: { recipient: zeroAddress, nativeTokenAmount: 0n, erc20TokenAddress: zeroAddress, erc20TokenAmount: 0n },
      },
      params: { ...mp, nonce: await gc.getSignerNonce(as) },
      message: `0x${'0'.repeat(64)}`, signature: '0x', data: (m.selector + (m.params ?? '0x').slice(2)) as Hex,
    } as unknown as MetaTransaction;
  }
  if (m.payment) (meta as any).txRecord = { ...(meta as any).txRecord, payment: m.payment };
  if (m.nonceOffset) (meta as any).params = { ...(meta as any).params, nonce: BigInt((meta as any).params.nonce) + m.nonceOffset };
  const version = await gc.protocolVersion();
  const typed = buildMetaTxTypedData(meta, ctx.account, ctx.net.chainId, version);
  const digest = hashTypedData(typed as any);
  if (!m.payment && !m.nonceOffset && !m.skipOnchainUnsigned && digest.toLowerCase() !== String((meta as any).message).toLowerCase()) {
    throw new Error(`Local EIP-712 digest ${digest} != contract digest ${(meta as any).message}`);
  }
  const signature: Hex = m.noSignature ? '0x' : await signer.signTypedData(typed);
  return { ...(meta as any), message: digest, signature } as MetaTransaction;
}

/** The meta-transaction for one encoded config batch (encoder output), signed by the owner. */
export function signBatch(ctx: Ctx, b: EncodedBatch, owner: Signer, extra: Pick<NewMeta, 'nonceOffset' | 'ttlSec'> = {}): Promise<MetaTransaction> {
  return signMeta(ctx, {
    target: ctx.account, value: 0n, selector: b.executionSelector, opType: b.operationType, handler: b.handlerSelector,
    params: b.executionParams, innerGas: BigInt(b.innerGas), ...extra,
  }, owner);
}

/**
 * Everything one account's broadcaster needs to apply the owner's batches, signed in one sitting (the Vault's
 * broadcaster runs on a second device, §7.2). Contains signatures, never a key. Submit in order: the nonces are
 * sequential.
 */
export interface SignedPackage {
  kind: 'niyam-signed-batches/1';
  chainId: number; account: Address; owner: Address; broadcaster: Address; profile: string;
  deadline: string;
  batches: { kind: 'guard' | 'role'; part: number; parts: number; actions: number; outerGas: string; meta: MetaTransaction }[];
}

export async function signPackage(ctx: Ctx, enc: { profile: string; batches: EncodedBatch[] }, owner: Signer, broadcaster: Address, ttlSec: bigint = META_TTL_SEC): Promise<SignedPackage> {
  const batches: SignedPackage['batches'] = [];
  for (const [i, b] of enc.batches.entries()) {
    const meta = await signBatch(ctx, b, owner, { nonceOffset: BigInt(i), ttlSec });
    batches.push({ kind: b.kind, part: b.part, parts: b.parts, actions: b.actions.length, outerGas: b.outerGas, meta });
  }
  const deadline = batches.length ? String((batches[0]!.meta as any).params.deadline) : '0';
  return { kind: 'niyam-signed-batches/1', chainId: ctx.net.chainId, account: ctx.account, owner: owner.address, broadcaster, profile: enc.profile, deadline, batches };
}

/** JSON with bigints kept exact (`{"$n":"123"}`), for SignedPackage files. */
export const packageToJson = (p: SignedPackage) => JSON.stringify(p, (_k, v) => (typeof v === 'bigint' ? { $n: v.toString() } : v), 2);
export function packageFromJson(s: string): SignedPackage {
  const p = JSON.parse(s, (_k, v) => (v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 1 && typeof v.$n === 'string' ? BigInt(v.$n) : v));
  if (p?.kind !== 'niyam-signed-batches/1' || !Array.isArray(p.batches)) throw new Error('Not a Niyam signed-batches package.');
  return p as SignedPackage;
}

/** The broadcaster submits a signed package, in order, stopping at the first batch whose record is not COMPLETED. */
export async function submitPackage(ctx: Ctx, pkg: SignedPackage, broadcaster: WalletClient, from: Address,
  onBatch?: (r: { kind: string; part: number; parts: number; actions: number; hash: Hex; receipt: TransactionReceipt; status: string }) => void | Promise<void>) {
  if (pkg.chainId !== ctx.net.chainId) throw new Error(`Package is for chain ${pkg.chainId}, not ${ctx.net.chainId}.`);
  if (pkg.account.toLowerCase() !== ctx.account.toLowerCase()) throw new Error('Package is for a different account.');
  if (pkg.broadcaster.toLowerCase() !== from.toLowerCase()) throw new Error(`Package names broadcaster ${pkg.broadcaster}, not ${from}.`);
  for (const b of pkg.batches) {
    const hash = await submitBatch(ctx, b.kind, b.meta, broadcaster, from, BigInt(b.outerGas));
    const receipt = (await ctx.pub.waitForTransactionReceipt({ hash, timeout: 180_000 })) as TransactionReceipt;
    const status = receipt.status === 'success' ? innerStatus(receipt, ctx.account) : 'REVERTED';
    await onBatch?.({ kind: b.kind, part: b.part, parts: b.parts, actions: b.actions, hash, receipt, status });
    if (status !== 'COMPLETED') return false;
  }
  return true;
}

/** The meta-transaction for raw guard actions (the proof's ad-hoc batches), signed by `owner`. */
export function signGuardActions(ctx: Ctx, actions: { actionType: number; data: Hex }[], owner: Signer, innerGas = GAS.innerConfig) {
  const params = guardConfigBatchExecutionParams(ctx.pub, ctx.net.contracts.GuardControllerDefinitions, actions as any);
  return signMeta(ctx, { target: ctx.account, value: 0n, selector: GC.GUARD_CONFIG_BATCH_EXECUTE_SELECTOR, opType: GC_OPS.CONTROLLER_CONFIG_BATCH, handler: GC.GUARD_CONFIG_BATCH_META_SELECTOR, params, innerGas }, owner);
}
export function signRoleActions(ctx: Ctx, actions: { actionType: number; data: Hex }[], owner: Signer, innerGas = GAS.innerConfig) {
  const params = roleConfigBatchExecutionParams(ctx.pub, ctx.net.contracts.RuntimeRBACDefinitions, actions as any);
  return signMeta(ctx, { target: ctx.account, value: 0n, selector: RBAC.ROLE_CONFIG_BATCH_EXECUTE_SELECTOR, opType: RBAC_OPS.ROLE_CONFIG_BATCH, handler: RBAC.ROLE_CONFIG_BATCH_META_SELECTOR, params, innerGas }, owner);
}

/** The broadcaster submits an owner-signed config batch. Returns the transaction hash. */
export async function submitBatch(ctx: Ctx, kind: 'guard' | 'role', meta: MetaTransaction, broadcaster: WalletClient, from: Address, gas: bigint = GAS.configBatch): Promise<Hex> {
  if (kind === 'guard') return (await new GuardController(ctx.pub, broadcaster, ctx.account, ctx.chain, ctx.owner).guardConfigBatchRequestAndApprove(meta, { from, gas, ...SEND })).hash;
  return (await new RuntimeRBAC(ctx.pub, broadcaster, ctx.account, ctx.chain, ctx.owner).roleConfigBatchRequestAndApprove(meta, { from, gas, ...SEND })).hash;
}

/** Self-owner mint (ARCHITECTURE §3.3): the wallet that sends it becomes the owner. */
/**
 * Mint with the explicit MINT_GAS_LIMIT. `precheck`: first simulate the same call, with the same gas, on `pub` (the
 * page's public RPC), so a mint that would revert fails here with its decoded reason before the wallet is asked.
 */
export async function mintAccount(pub: PublicClient, ownerWallet: WalletClient, net: NetworkConfig, chain: Chain,
  p: { owner: Address; broadcaster: Address; recovery: Address; timeLockPeriodSec: bigint }, opts: { precheck?: boolean } = {}) {
  const factory = new BasicFactory(pub, ownerWallet, net.contracts.BasicFactory, chain, MINT_GAS_LIMIT);
  const r = await factory.cloneBlox({ initialOwner: p.owner, broadcaster: p.broadcaster, recovery: p.recovery, timeLockPeriodSec: p.timeLockPeriodSec },
    { from: p.owner, gas: MINT_GAS_LIMIT, simulationMode: opts.precheck ? 'strict' : SEND.simulationMode });
  const receipt = await pub.waitForTransactionReceipt({ hash: r.hash, timeout: 180_000 });
  const account = factory.cloneAddressFromReceipt(receipt);
  return { hash: r.hash, receipt, account: account ? (account as Address) : undefined, factory };
}

/** Read the minted account's roles back. */
export async function readRoles(pub: PublicClient, chain: Chain, account: Address, owner: Address) {
  const gc = new GuardController(pub, undefined, account, chain, owner);
  const [o, broadcasters, recovery, timelock] = await Promise.all([gc.owner(), gc.getBroadcasters(), gc.getRecovery(), gc.getTimeLockPeriodSec()]);
  return { owner: o as Address, broadcasters: broadcasters as Address[], recovery: recovery as Address, timeLockPeriodSec: timelock as bigint };
}

/** Last record outcome this account emitted in the receipt. */
export function innerOutcome(rc: TransactionReceipt, account: Address) {
  const outs = readInnerOutcomes(rc).filter((o) => o.address.toLowerCase() === account.toLowerCase());
  return outs[outs.length - 1];
}
export const innerStatus = (rc: TransactionReceipt, account: Address): string => innerOutcome(rc, account)?.statusName ?? 'none';

/** A pending record's release time and status, read from the account. */
export async function recordOf(pub: PublicClient, chain: Chain, account: Address, txId: bigint, readAs: Address) {
  const rec: any = await new GuardController(pub, undefined, account, chain, readAs).getTransaction(txId, readAs);
  return { txId, status: Number(rec.status), releaseTime: BigInt(rec.releaseTime), target: rec.params?.target as Address, value: BigInt(rec.params?.value ?? 0), selector: rec.params?.executionSelector as Hex };
}

/** Replay a mined transaction at its parent block to recover the revert reason. */
export async function decodeMinedRevert(pub: PublicClient, hash: Hex, rc: TransactionReceipt) {
  const tx = await pub.getTransaction({ hash });
  try {
    await pub.call({ account: tx.from, to: tx.to!, data: tx.input, value: tx.value, gas: tx.gas, blockNumber: rc.blockNumber - 1n });
    return { name: 'replay-did-not-revert', args: [] as unknown[] };
  } catch (e) {
    const data = extractRevertData(e);
    const d = data ? decodeRevert(data, ALL_ERROR_ABI as unknown as readonly unknown[]) : undefined;
    return d ? { name: d.errorName, args: [...d.argsList] as unknown[] } : { name: data ? `raw ${data}` : 'no revert data', args: [] as unknown[] };
  }
}

/**
 * Read every protected role's permissions back and the whitelist under each selector, and check the negative:
 * no role holds native transfer, transfer, transferFrom or approve (§8 invariant 9). `readAs` must hold a role.
 */
export async function auditPermissions(pub: PublicClient, chain: Chain, account: Address, readAs: Address, expect: { whitelist: Record<string, Address[]> }) {
  const gc = new GuardController(pub, undefined, account, chain, readAs);
  const notes: string[] = [];
  let ok = true;
  const NEVER: Record<string, string> = {
    [GC.NATIVE_TRANSFER_SELECTOR.toLowerCase()]: 'NATIVE_TRANSFER_SELECTOR',
    '0xa9059cbb': 'transfer(address,uint256)',
    '0x23b872dd': 'transferFrom(address,address,uint256)',
    '0x095ea7b3': 'approve(address,uint256)',
  };
  for (const [sel, want] of Object.entries(expect.whitelist)) {
    const wl = (await gc.getFunctionWhitelistTargets(sel as Hex, readAs)) as Address[];
    const same = wl.length === want.length && want.every((w) => wl.some((x) => x.toLowerCase() === w.toLowerCase()));
    if (!same) ok = false;
    notes.push(`whitelist ${sel}: [${wl.join(', ')}]${same ? '' : ` — expected [${want.join(', ')}]`}`);
  }
  const held: Record<string, string[]> = {};
  const niyamPayBitmap: Record<string, number | null> = {};
  for (const [name, role] of Object.entries(ROLES)) {
    const perms: any[] = await gc.getActiveRolePermissions(role, readAs);
    const sels = perms.map((p) => String(p.functionSelector).toLowerCase());
    const bad = Object.entries(NEVER).filter(([s]) => sels.includes(s)).map(([, n]) => n);
    const also = Object.keys(FORBIDDEN_SELECTORS).filter((s) => sels.includes(s) && !NEVER[s]);
    if (bad.length || also.length) ok = false;
    held[name] = [...bad, ...also];
    const np = perms.find((p) => String(p.functionSelector).toLowerCase() === NIYAM_PAY_SELECTOR.toLowerCase());
    niyamPayBitmap[name] = np ? Number(np.grantedActionsBitmap) : null;
    notes.push(`${name}: ${perms.length} grants; niyamPay bitmap ${np ? np.grantedActionsBitmap : 'none'}; forbidden held: ${bad.length || also.length ? [...bad, ...also].join(', ') : 'none'}`);
  }
  return { ok, notes, held, niyamPayBitmap };
}

/**
 * Wallet-free read-back of any account (the /provision "Check an account" box): which factory minted it, who holds
 * each role, whom `niyamPay` may pay, and whether any role holds native transfer, transfer, transferFrom or approve.
 * `owner()` is public; every other getter is read as that owner (an eth_call, no signature).
 */
export async function readProtection(pub: PublicClient, chain: Chain, net: NetworkConfig, account: Address) {
  const owner = (await new GuardController(pub, undefined, account, chain).owner()) as Address;
  const official = Boolean(await new BasicFactory(pub, undefined, net.contracts.BasicFactory, chain).isClone(account));
  const roles = await readRoles(pub, chain, account, owner);
  const payees = (await new GuardController(pub, undefined, account, chain, owner).getFunctionWhitelistTargets(NIYAM_PAY_SELECTOR, owner)) as Address[];
  const audit = await auditPermissions(pub, chain, account, owner, { whitelist: { [NIYAM_PAY_SELECTOR]: payees } });
  const forbidden = [...new Set(Object.values(audit.held).flat())];
  return { account, official, owner, broadcasters: roles.broadcasters, recovery: roles.recovery, timeLockPeriodSec: roles.timeLockPeriodSec, payees, forbidden, protected: official && forbidden.length === 0 };
}
