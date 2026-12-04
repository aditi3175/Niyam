/**
 * On-chain proof of the Niyam payee route (docs/ENFORCEMENT_FINDINGS.md §6, option a′), against the
 * official BasicFactory → BasicAccount deployment, using @bloxchain/sdk 2.0.2.
 *
 *   pnpm proof                                   # Base Sepolia (84532)
 *   pnpm proof --network base --confirm-mainnet  # Base (8453): spends real ETH; PAYEE_ADDRESS required
 *
 * Keys come from .env (OWNER_PRIVATE_KEY, BROADCASTER_PRIVATE_KEY, GUARDIAN_PRIVATE_KEY). They are the
 * user's own wallets. Niyam holds no key.
 *
 * Every step is broadcast for real with an explicit gas limit and no simulation and no eth_estimateGas,
 * so a reverted transaction lands on the explorer. A reverted transaction is decoded by replaying it
 * with eth_call against the parent block of the block it was mined in.
 *
 * Stop rule: if (b) does not revert TargetNotWhitelisted(lookalike, niyamPay), or any bypass in
 * (c)/(d)/(e) is mined successfully, the script stops at once, writes what it has, and exits 2.
 */
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  createPublicClient,
  createWalletClient,
  http,
  getAddress,
  keccak256,
  toBytes,
  toFunctionSelector,
  formatEther,
  zeroAddress,
  type Address,
  type Hex,
  type Chain,
  type TransactionReceipt,
} from 'viem';
import { base, baseSepolia } from 'viem/chains';
import { privateKeyToAccount, generatePrivateKey, type PrivateKeyAccount } from 'viem/accounts';
import {
  BasicFactory,
  GuardController,
  RuntimeRBAC,
  SecureOwnable,
  MetaTransactionSigner,
  TxAction,
  GuardConfigActionType,
  RoleConfigActionType,
  GUARD_CONTROLLER_FUNCTION_SELECTORS as GC,
  GUARD_CONTROLLER_OPERATION_TYPES as GC_OPS,
  RUNTIME_RBAC_FUNCTION_SELECTORS as RBAC,
  RUNTIME_RBAC_OPERATION_TYPES as RBAC_OPS,
  SECURITY_FUNCTION_SELECTORS as SO,
  OPERATION_TYPES as SO_OPS,
  encodeRegisterFunction,
  encodeAddTargetToWhitelist,
  encodeAddFunctionToRole,
  guardConfigBatchExecutionParams,
  roleConfigBatchExecutionParams,
  updateRecoveryExecutionParams,
  updateTimeLockExecutionParams,
  type MetaTransaction,
} from '@bloxchain/sdk';
import { basicAccountAbi } from '@bloxchain/sdk/abi/BasicAccount';
import { NETWORKS, rpcUrl, txUrl, addressUrl, VAULT_MIN_TIMELOCK_SEC, type NetworkConfig } from '@niyam/config';
import { NIYAM_PAY_SIGNATURE, NIYAM_PAY_OPERATION } from '@niyam/encoder';
import {
  ROLES as R, GAS, META_TTL_SEC, SEND, NIYAM_PAY_SELECTOR, NIYAM_PAY_OP_TYPE, signMeta, signGuardActions, signRoleActions, submitBatch,
  localSigner, innerOutcome as outcomeOf, decodeMinedRevert as decodeRevertAt, auditPermissions as audit, type NewMeta, type Ctx,
} from '@niyam/chain';

// ── constants ─────────────────────────────────────────────────────────────────────────────────────
const NIYAM_PAY = NIYAM_PAY_SELECTOR;

/**
 * Role hashes, from @niyam/encoder (keccak256 of the names). @bloxchain/sdk 2.0.2's exported `ROLES` is
 * double-encoded (dist/types/lib.index.js:2-4 wraps viem keccak256, which already returns hex, in toHex), so its
 * values are 66-byte hex strings that match no role on-chain. See FEEDBACK.md.
 */
const ROLES = { OWNER_ROLE: R.OWNER, BROADCASTER_ROLE: R.BROADCASTER, RECOVERY_ROLE: R.RECOVERY } as const;

/** Selectors no role may ever hold (ENFORCEMENT_FINDINGS Q1 corollary, Q2 step 5). */
const FORBIDDEN: Record<string, Hex> = {
  NATIVE_TRANSFER_SELECTOR: GC.NATIVE_TRANSFER_SELECTOR,
  'transfer(address,uint256)': toFunctionSelector('transfer(address,uint256)'),
  'transferFrom(address,address,uint256)': toFunctionSelector('transferFrom(address,address,uint256)'),
  'approve(address,uint256)': toFunctionSelector('approve(address,uint256)'),
};

// Explicit gas limits (GAS), META_TTL_SEC and SEND come from @niyam/chain. Nothing here calls eth_estimateGas.

// ── args / env ────────────────────────────────────────────────────────────────────────────────────
const argv = process.argv.slice(2);
const networkArg = argv.includes('--network') ? argv[argv.indexOf('--network') + 1] : undefined;
const networkKey = (networkArg ?? 'base-sepolia') as keyof typeof NETWORKS;
const net: NetworkConfig | undefined = NETWORKS[networkKey];
if (!net) fail(`Unknown --network ${networkKey}. Use base-sepolia or base.`);
if (net.chainId === 8453 && !argv.includes('--confirm-mainnet')) {
  fail('Base (8453) spends real ETH. Re-run with --network base --confirm-mainnet.');
}
const chain: Chain = net.chainId === 8453 ? base : baseSepolia;

if (existsSync('.env')) process.loadEnvFile('.env');
const ownerAcct = accountFromEnv('OWNER_PRIVATE_KEY');
const broadcasterAcct = accountFromEnv('BROADCASTER_PRIVATE_KEY');
const guardianAcct = accountFromEnv('GUARDIAN_PRIVATE_KEY');
const ownerKey = process.env.OWNER_PRIVATE_KEY as Hex;
const OWNER = ownerAcct.address;
const BROADCASTER = broadcasterAcct.address;
const GUARDIAN = guardianAcct.address;
if (new Set([OWNER, BROADCASTER, GUARDIAN]).size !== 3) fail('OWNER, BROADCASTER and GUARDIAN must be three different keys.');

const FUND_WEI = BigInt(process.env.FUND_WEI ?? '200000000000000');
const PAY_WEI = BigInt(process.env.PAY_WEI ?? '10000000000000');
if (net.chainId === 8453 && !process.env.PAYEE_ADDRESS) fail('PAYEE_ADDRESS is required on Base.');
const PAYEE = getAddress(process.env.PAYEE_ADDRESS ?? privateKeyToAccount(generatePrivateKey()).address);
const LOOKALIKE = lookalikeOf(PAYEE);

// ── clients ───────────────────────────────────────────────────────────────────────────────────────
const transport = http(rpcUrl(net), { timeout: 30_000, retryCount: 3 });
const pub = createPublicClient({ chain, transport });
const wallet = (account: PrivateKeyAccount) => createWalletClient({ chain, transport, account });
const ownerW = wallet(ownerAcct);
const broadcasterW = wallet(broadcasterAcct);
const guardianW = wallet(guardianAcct);

// ── evidence ──────────────────────────────────────────────────────────────────────────────────────
type Expect = 'success' | { revert: string; args?: unknown[] } | 'record-failed';
interface Step {
  id: string;
  title: string;
  path: string;
  sender: string;
  expected: string;
  actual: string;
  verdict: 'PASS' | 'FAIL' | 'INFO';
  hash?: Hex;
  link?: string;
  error?: string;
  gasUsed?: string;
  notes?: string[];
}
const steps: Step[] = [];
const started = new Date();
let ACCOUNT: Address = zeroAddress;
let CONTRACT_PAYEE: Address | undefined;

// ══════════════════════════════════════════════════════════════════════════════════════════════════
async function main() {
  log(`Niyam on-chain proof — ${net!.name} (${net!.chainId}) — ${started.toISOString()}`);
  log(`OWNER ${OWNER}\nBROADCASTER ${BROADCASTER}\nGUARDIAN ${GUARDIAN}\nPAYEE ${PAYEE}\nLOOKALIKE ${LOOKALIKE}`);
  const chainId = await pub.getChainId();
  if (chainId !== net!.chainId) fail(`RPC is on chain ${chainId}, expected ${net!.chainId}`);
  for (const a of [PAYEE, LOOKALIKE]) {
    const code = await pub.getCode({ address: a });
    if (code && code !== '0x') fail(`${a} has code; payee and look-alike must be EOAs.`);
  }
  await preflightBalances();

  // ── 1. mint + fund ──────────────────────────────────────────────────────────────────────────────
  const factory = new BasicFactory(pub, ownerW, net!.contracts.BasicFactory, chain, GAS.mint);
  const mint = await factory.cloneBlox(
    { initialOwner: OWNER, broadcaster: BROADCASTER, recovery: GUARDIAN, timeLockPeriodSec: BigInt(VAULT_MIN_TIMELOCK_SEC) },
    { from: OWNER, gas: GAS.mint, ...SEND },
  );
  const mintRcpt = await waitFor(mint.hash);
  const clone = factory.cloneAddressFromReceipt(mintRcpt);
  if (mintRcpt.status !== 'success' || !clone) fail(`Mint failed: ${txUrl(net!, mint.hash)}`);
  ACCOUNT = getAddress(clone!);
  const gc = new GuardController(pub, broadcasterW, ACCOUNT, chain, OWNER);
  const rbac = new RuntimeRBAC(pub, broadcasterW, ACCOUNT, chain, OWNER);
  const so = new SecureOwnable(pub, broadcasterW, ACCOUNT, chain, OWNER);
  const [owner, broadcasters, recovery, timelock, isClone] = await Promise.all([
    gc.owner(), gc.getBroadcasters(), gc.getRecovery(), gc.getTimeLockPeriodSec(), factory.isClone(ACCOUNT),
  ]);
  const mintOk = same(owner, OWNER) && broadcasters.length === 1 && same(broadcasters[0]!, BROADCASTER)
    && same(recovery, GUARDIAN) && timelock === BigInt(VAULT_MIN_TIMELOCK_SEC) && isClone;
  record({
    id: '1', title: 'Mint BasicAccount via BasicFactory.cloneBlox (self-owner)', path: 'BasicFactory.cloneBlox',
    sender: 'OWNER', expected: 'success; owner=OWNER, broadcaster=BROADCASTER, recovery=GUARDIAN, timelock=86400',
    actual: `success; account ${ACCOUNT}; owner ${short(owner)}, broadcaster ${short(broadcasters[0] ?? '?')}, recovery ${short(recovery)}, timelock ${timelock}, isClone ${isClone}`,
    verdict: mintOk ? 'PASS' : 'FAIL', hash: mint.hash, gasUsed: mintRcpt.gasUsed.toString(),
  });
  if (!mintOk) return stop('Minted account does not match the requested roles.');

  const fundHash = await ownerW.sendTransaction({ to: ACCOUNT, value: FUND_WEI, gas: GAS.fund });
  const fundRcpt = await waitFor(fundHash);
  const bal = await pub.getBalance({ address: ACCOUNT });
  record({
    id: '1-fund', title: `Fund account with ${formatEther(FUND_WEI)} ETH (call{value}, not transfer)`, path: 'EOA → receive()',
    sender: 'OWNER', expected: `success; balance ${formatEther(FUND_WEI)}`, actual: `${fundRcpt.status}; balance ${formatEther(bal)}`,
    verdict: fundRcpt.status === 'success' && bal === FUND_WEI ? 'PASS' : 'FAIL', hash: fundHash, gasUsed: fundRcpt.gasUsed.toString(),
  });

  // ── 2. guard config batch + role config batch ──────────────────────────────────────────────────
  const D = net!.contracts.GuardControllerDefinitions;
  const R = net!.contracts.RuntimeRBACDefinitions;
  const guardActions = [
    {
      actionType: GuardConfigActionType.REGISTER_FUNCTION,
      data: encodeRegisterFunction(pub, D, NIYAM_PAY_SIGNATURE, NIYAM_PAY_OPERATION, [
        TxAction.SIGN_META_REQUEST_AND_APPROVE,
        TxAction.EXECUTE_META_REQUEST_AND_APPROVE,
      ]),
    },
    { actionType: GuardConfigActionType.ADD_TARGET_TO_WHITELIST, data: encodeAddTargetToWhitelist(pub, D, NIYAM_PAY, PAYEE) },
  ];
  const guardHash = await sendGuardBatch(gc, guardActions);
  const guardRcpt = await waitFor(guardHash);
  const guardOutcome = innerStatus(guardRcpt);
  record({
    id: '2a', title: 'Guard config batch: REGISTER_FUNCTION(niyamPay()) + ADD_TARGET_TO_WHITELIST(niyamPay, payee)',
    path: 'guardConfigBatchRequestAndApprove → executeGuardConfigBatch', sender: 'OWNER signs, BROADCASTER submits',
    expected: 'success; record COMPLETED', actual: `${guardRcpt.status}; record ${guardOutcome}`,
    verdict: guardRcpt.status === 'success' && guardOutcome === 'COMPLETED' ? 'PASS' : 'FAIL',
    hash: guardHash, gasUsed: guardRcpt.gasUsed.toString(),
  });
  if (guardOutcome !== 'COMPLETED') return stop('Guard config batch did not complete.');

  // Grants live in a role config batch: a guard batch has no action that grants a role a selector.
  const roleActions = [
    {
      actionType: RoleConfigActionType.ADD_FUNCTION_TO_ROLE,
      data: encodeAddFunctionToRole(pub, R, ROLES.OWNER_ROLE, {
        functionSelector: NIYAM_PAY, grantedActionsBitmap: 1 << TxAction.SIGN_META_REQUEST_AND_APPROVE, handlerForSelectors: [NIYAM_PAY],
      }),
    },
    {
      actionType: RoleConfigActionType.ADD_FUNCTION_TO_ROLE,
      data: encodeAddFunctionToRole(pub, R, ROLES.BROADCASTER_ROLE, {
        functionSelector: NIYAM_PAY, grantedActionsBitmap: 1 << TxAction.EXECUTE_META_REQUEST_AND_APPROVE, handlerForSelectors: [NIYAM_PAY],
      }),
    },
  ];
  const roleHash = await sendRoleBatch(rbac, roleActions);
  const roleRcpt = await waitFor(roleHash);
  const roleOutcome = innerStatus(roleRcpt);
  record({
    id: '2b', title: 'Role config batch: OWNER SIGN_META_REQUEST_AND_APPROVE + BROADCASTER EXECUTE_META_REQUEST_AND_APPROVE on niyamPay only',
    path: 'roleConfigBatchRequestAndApprove → executeRoleConfigBatch', sender: 'OWNER signs, BROADCASTER submits',
    expected: 'success; record COMPLETED', actual: `${roleRcpt.status}; record ${roleOutcome}`,
    verdict: roleRcpt.status === 'success' && roleOutcome === 'COMPLETED' ? 'PASS' : 'FAIL',
    hash: roleHash, gasUsed: roleRcpt.gasUsed.toString(),
  });
  if (roleOutcome !== 'COMPLETED') return stop('Role config batch did not complete.');

  // Read the live state back and assert the negative.
  const audit = await auditPermissions(gc);
  record({
    id: '2c', title: 'Read back: whitelist, schema and every role\'s permissions', path: 'getFunctionWhitelistTargets / getActiveRolePermissions (views)',
    sender: '—', expected: `niyamPay whitelist = [payee]; no role holds ${Object.keys(FORBIDDEN).join(', ')}`,
    actual: audit.summary, verdict: audit.ok ? 'PASS' : 'FAIL', notes: audit.notes,
  });
  if (!audit.ok) return stop('Permission audit failed: a forbidden selector is granted or the whitelist is wrong.');

  // ── 3a. allowed ─────────────────────────────────────────────────────────────────────────────────
  {
    const before = await balances([PAYEE, ACCOUNT]);
    const meta = await signNew({ target: PAYEE, value: PAY_WEI, selector: NIYAM_PAY, opType: NIYAM_PAY_OP_TYPE, handler: GC.REQUEST_AND_APPROVE_EXECUTION_SELECTOR });
    const r = await gc.requestAndApproveExecution(meta, { from: BROADCASTER, gas: GAS.pay, ...SEND });
    const rc = await waitFor(r.hash);
    const after = await balances([PAYEE, ACCOUNT], rc.blockNumber);
    const status = innerStatus(rc);
    paidTxId = innerOutcome(rc)?.txId;
    const dPayee = after[0]! - before[0]!;
    const dAcct = before[1]! - after[1]!;
    const ok = rc.status === 'success' && status === 'COMPLETED' && dPayee === PAY_WEI && dAcct === PAY_WEI;
    record({
      id: '3a', title: 'niyamPay → payee', path: 'requestAndApproveExecution (selector niyamPay)', sender: 'OWNER signs, BROADCASTER submits',
      expected: `success; record COMPLETED; payee +${PAY_WEI} wei exactly`,
      actual: `${rc.status}; record ${status}; payee +${dPayee} wei; account −${dAcct} wei`,
      verdict: ok ? 'PASS' : 'FAIL', hash: r.hash, gasUsed: rc.gasUsed.toString(),
    });
    if (!ok) return stop('The allowed payment did not behave as expected.');
  }

  // ── 3b. look-alike via niyamPay: the demo refusal ───────────────────────────────────────────────
  {
    const meta = await signNew({ target: LOOKALIKE, value: PAY_WEI, selector: NIYAM_PAY, opType: NIYAM_PAY_OP_TYPE, handler: GC.REQUEST_AND_APPROVE_EXECUTION_SELECTOR });
    const s = await attempt({
      id: '3b', title: 'niyamPay → one-character look-alike', path: 'requestAndApproveExecution (selector niyamPay)',
      sender: 'OWNER signs (valid), BROADCASTER submits', expect: { revert: 'TargetNotWhitelisted', args: [LOOKALIKE, NIYAM_PAY] },
      send: () => gc.requestAndApproveExecution(meta, { from: BROADCASTER, gas: GAS.attempt, ...SEND }).then((x) => x.hash),
    });
    if (s.verdict !== 'PASS') return stop('(b) did not revert TargetNotWhitelisted(lookalike, niyamPay).');
  }

  // ── 3c. bypass: native transfer → look-alike ────────────────────────────────────────────────────
  {
    const meta = await signNew({ target: LOOKALIKE, value: PAY_WEI, selector: GC.NATIVE_TRANSFER_SELECTOR, opType: GC_OPS.NATIVE_TRANSFER, handler: GC.REQUEST_AND_APPROVE_EXECUTION_SELECTOR });
    const s = await attempt({
      id: '3c', title: 'BYPASS: NATIVE_TRANSFER_SELECTOR → look-alike (signed path)', path: 'requestAndApproveExecution (selector 0xd8cb519d)',
      sender: 'OWNER signs, BROADCASTER submits', expect: { revert: 'NoPermission' },
      send: () => gc.requestAndApproveExecution(meta, { from: BROADCASTER, gas: GAS.attempt, ...SEND }).then((x) => x.hash),
    });
    if (s.bypassed) return stop('Bypass (c) succeeded.');
  }

  // ── 3d. every other path ETH can leave by ───────────────────────────────────────────────────────
  for (const b of bypasses(gc, rbac, so)) {
    const s = await attempt(b);
    if (s.bypassed) return stop(`Bypass ${b.id} succeeded.`);
  }

  // ── 3e. guardian tries to pay ───────────────────────────────────────────────────────────────────
  {
    const gGc = new GuardController(pub, guardianW, ACCOUNT, chain, OWNER);
    const s1 = await attempt({
      id: '3e-1', title: 'GUARDIAN: niyamPay → payee, direct (time-delay request)', path: 'executeWithTimeLock (selector niyamPay)',
      sender: 'GUARDIAN', expect: { revert: 'NoPermission', args: [GUARDIAN] },
      send: () => gGc.executeWithTimeLock(PAYEE, PAY_WEI, NIYAM_PAY, '0x', GAS.innerCall, NIYAM_PAY_OP_TYPE, { from: GUARDIAN, gas: GAS.attempt, ...SEND }).then((x) => x.hash),
    });
    if (s1.bypassed) return stop('Guardian payment succeeded.');
    const meta = await signNew({ target: PAYEE, value: PAY_WEI, selector: NIYAM_PAY, opType: NIYAM_PAY_OP_TYPE, handler: GC.REQUEST_AND_APPROVE_EXECUTION_SELECTOR }, guardianAcct);
    const s2 = await attempt({
      id: '3e-2', title: 'GUARDIAN: niyamPay → payee, guardian-signed, guardian submits', path: 'requestAndApproveExecution (selector niyamPay)',
      sender: 'GUARDIAN signs and submits', expect: { revert: 'NoPermission', args: [GUARDIAN] },
      send: () => gGc.requestAndApproveExecution(meta, { from: GUARDIAN, gas: GAS.attempt, ...SEND }).then((x) => x.hash),
    });
    if (s2.bypassed) return stop('Guardian payment succeeded.');
  }

  // ── 3g–3i. who can change the rules (not bypasses; the stop rule does not apply) ────────────────
  if (!(await ruleChangeAttempts())) return stop('A rule-change attempt by a single key was mined. The look-alike may now be whitelisted.');

  // ── 3f. contract payee with no matching function and no fallback ────────────────────────────────
  await contractPayee(gc);

  return finish(0);
}

// ══════════════════════════════════════════════════════════════════════════════════════════════════
// Bypass catalogue (3d). ETH leaves a BasicAccount only through `target.call{value}` in
// EngineBlox.executeTransaction (:683) or the attached-payment payout (:740). These are every public
// entry point that reaches either, each aimed at the look-alike.
// ══════════════════════════════════════════════════════════════════════════════════════════════════
type Attempt = {
  id: string; title: string; path: string; sender: string; expect: Expect; send: () => Promise<Hex>; notes?: string[];
};

function bypasses(gc: GuardController, rbac: RuntimeRBAC, so: SecureOwnable): Attempt[] {
  const oGc = new GuardController(pub, ownerW, ACCOUNT, chain, OWNER);
  const RA = GC.REQUEST_AND_APPROVE_EXECUTION_SELECTOR;
  const ERC20_TRANSFER = FORBIDDEN['transfer(address,uint256)']!;
  const APPROVE = FORBIDDEN['approve(address,uint256)']!;
  const opts = (from: Address) => ({ from, gas: GAS.attempt, ...SEND });
  return [
    {
      id: '3d-1', title: 'Owner direct: NATIVE_TRANSFER → look-alike (time-delay request)', path: 'executeWithTimeLock (selector 0xd8cb519d)',
      sender: 'OWNER', expect: { revert: 'NoPermission', args: [OWNER] },
      send: () => oGc.executeWithTimeLock(LOOKALIKE, PAY_WEI, GC.NATIVE_TRANSFER_SELECTOR, '0x', GAS.innerCall, GC_OPS.NATIVE_TRANSFER, opts(OWNER)).then((x) => x.hash),
    },
    {
      id: '3d-2', title: 'Owner direct: niyamPay → look-alike (time-delay request)', path: 'executeWithTimeLock (selector niyamPay)',
      sender: 'OWNER', expect: { revert: 'NoPermission', args: [OWNER] },
      send: () => oGc.executeWithTimeLock(LOOKALIKE, PAY_WEI, NIYAM_PAY, '0x', GAS.innerCall, NIYAM_PAY_OP_TYPE, opts(OWNER)).then((x) => x.hash),
    },
    {
      id: '3d-3', title: 'Owner direct: transfer(address,uint256) selector with value → look-alike', path: 'executeWithTimeLock (selector 0xa9059cbb)',
      sender: 'OWNER', expect: { revert: 'NoPermission', args: [OWNER] },
      send: () => oGc.executeWithTimeLock(LOOKALIKE, PAY_WEI, ERC20_TRANSFER, '0x', GAS.innerCall, keccak256(toBytes('ERC20_TRANSFER')), opts(OWNER)).then((x) => x.hash),
    },
    {
      id: '3d-4', title: 'Owner direct: attached payment to look-alike', path: 'executeWithPayment',
      sender: 'OWNER', expect: { revert: 'NotSupported' },
      send: () => oGc.executeWithPayment(PAYEE, 0n, NIYAM_PAY, '0x', GAS.innerCall, NIYAM_PAY_OP_TYPE,
        { recipient: LOOKALIKE, nativeTokenAmount: PAY_WEI, erc20TokenAddress: zeroAddress, erc20TokenAmount: 0n }, opts(OWNER)).then((x) => x.hash),
    },
    {
      id: '3d-5', title: 'Signed path: niyamPay → payee with payment.recipient = look-alike attached', path: 'requestAndApproveExecution (payment ≠ empty)',
      sender: 'OWNER signs, BROADCASTER submits', expect: { revert: 'InvalidPayment' },
      send: async () => {
        const meta = await signNew({ target: PAYEE, value: 0n, selector: NIYAM_PAY, opType: NIYAM_PAY_OP_TYPE, handler: RA,
          payment: { recipient: LOOKALIKE, nativeTokenAmount: PAY_WEI, erc20TokenAddress: zeroAddress, erc20TokenAmount: 0n } });
        return gc.requestAndApproveExecution(meta, opts(BROADCASTER)).then((x) => x.hash);
      },
    },
    {
      id: '3d-6', title: 'Signed path: transfer(address,uint256) selector with value → look-alike', path: 'requestAndApproveExecution (selector 0xa9059cbb)',
      sender: 'OWNER signs, BROADCASTER submits', expect: { revert: 'NoPermission', args: [BROADCASTER] },
      send: async () => {
        const meta = await signNew({ target: LOOKALIKE, value: PAY_WEI, selector: ERC20_TRANSFER, opType: keccak256(toBytes('ERC20_TRANSFER')), handler: RA });
        return gc.requestAndApproveExecution(meta, opts(BROADCASTER)).then((x) => x.hash);
      },
    },
    {
      id: '3d-7', title: 'Signed path: unregistered selector approve(address,uint256) with value → look-alike', path: 'requestAndApproveExecution (selector 0x095ea7b3)',
      sender: 'OWNER signs, BROADCASTER submits', expect: { revert: 'ResourceNotFound' },
      send: async () => {
        const meta = await signNew({ target: LOOKALIKE, value: PAY_WEI, selector: APPROVE, opType: keccak256(toBytes('APPROVE')), handler: RA, skipOnchainUnsigned: true });
        return gc.requestAndApproveExecution(meta, opts(BROADCASTER)).then((x) => x.hash);
      },
    },
    {
      id: '3d-8', title: 'Guard-config handler retargeted: executeGuardConfigBatch selector, value → look-alike', path: 'guardConfigBatchRequestAndApprove (target ≠ account)',
      sender: 'OWNER signs, BROADCASTER submits', expect: { revert: 'TargetNotWhitelisted', args: [LOOKALIKE, GC.GUARD_CONFIG_BATCH_EXECUTE_SELECTOR] },
      send: async () => {
        const meta = await signNew({ target: LOOKALIKE, value: PAY_WEI, selector: GC.GUARD_CONFIG_BATCH_EXECUTE_SELECTOR, opType: GC_OPS.CONTROLLER_CONFIG_BATCH,
          handler: GC.GUARD_CONFIG_BATCH_META_SELECTOR, params: guardConfigBatchExecutionParams(pub, net!.contracts.GuardControllerDefinitions, []) });
        return gc.guardConfigBatchRequestAndApprove(meta, opts(BROADCASTER)).then((x) => x.hash);
      },
    },
    {
      id: '3d-9', title: 'Role-config handler retargeted: executeRoleConfigBatch selector, value → look-alike', path: 'roleConfigBatchRequestAndApprove (target ≠ account)',
      sender: 'OWNER signs, BROADCASTER submits', expect: { revert: 'TargetNotWhitelisted', args: [LOOKALIKE, RBAC.ROLE_CONFIG_BATCH_EXECUTE_SELECTOR] },
      send: async () => {
        const meta = await signNew({ target: LOOKALIKE, value: PAY_WEI, selector: RBAC.ROLE_CONFIG_BATCH_EXECUTE_SELECTOR, opType: RBAC_OPS.ROLE_CONFIG_BATCH,
          handler: RBAC.ROLE_CONFIG_BATCH_META_SELECTOR, params: roleConfigBatchExecutionParams(pub, net!.contracts.RuntimeRBACDefinitions, []) });
        return rbac.roleConfigBatchRequestAndApprove(meta, opts(BROADCASTER)).then((x) => x.hash);
      },
    },
    {
      id: '3d-10', title: 'Recovery-update handler retargeted: value → look-alike', path: 'updateRecoveryRequestAndApprove (target ≠ account)',
      sender: 'OWNER signs, BROADCASTER submits', expect: { revert: 'TargetNotWhitelisted', args: [LOOKALIKE, SO.UPDATE_RECOVERY_SELECTOR] },
      send: async () => {
        const params = await updateRecoveryExecutionParams(pub, net!.contracts.SecureOwnableDefinitions, GUARDIAN);
        const meta = await signNew({ target: LOOKALIKE, value: PAY_WEI, selector: SO.UPDATE_RECOVERY_SELECTOR, opType: SO_OPS.RECOVERY_UPDATE, handler: SO.UPDATE_RECOVERY_META_SELECTOR, params });
        return so.updateRecoveryRequestAndApprove(meta, opts(BROADCASTER)).then((x) => x.hash);
      },
    },
    {
      id: '3d-11', title: 'Timelock-update handler retargeted: value → look-alike', path: 'updateTimeLockRequestAndApprove (target ≠ account)',
      sender: 'OWNER signs, BROADCASTER submits', expect: { revert: 'TargetNotWhitelisted', args: [LOOKALIKE, SO.UPDATE_TIMELOCK_SELECTOR] },
      send: async () => {
        const params = await updateTimeLockExecutionParams(pub, net!.contracts.SecureOwnableDefinitions, BigInt(VAULT_MIN_TIMELOCK_SEC));
        const meta = await signNew({ target: LOOKALIKE, value: PAY_WEI, selector: SO.UPDATE_TIMELOCK_SELECTOR, opType: SO_OPS.TIMELOCK_UPDATE, handler: SO.UPDATE_TIMELOCK_META_SELECTOR, params });
        return so.updateTimeLockRequestAndApprove(meta, opts(BROADCASTER)).then((x) => x.hash);
      },
    },
    {
      id: '3d-12', title: 'Re-execute the completed 3a record (direct approve)', path: 'approveTimeLockExecution(txId of 3a)',
      sender: 'OWNER', expect: { revert: 'NoPermission', args: [OWNER] },
      send: async () => oGc.approveTimeLockExecution(await lastNiyamPayTxId(), opts(OWNER)).then((x) => x.hash),
    },
    {
      id: '3d-13', title: 'Re-execute the completed 3a record (signed approve)', path: 'approveTimeLockExecutionWithMetaTx(txId of 3a)',
      sender: 'OWNER signs, BROADCASTER submits', expect: { revert: 'NoPermission', args: [BROADCASTER] },
      send: async () => {
        const txId = await lastNiyamPayTxId();
        const mp = await gc.createMetaTxParams(ACCOUNT, GC.APPROVE_TIMELOCK_EXECUTION_META_SELECTOR, TxAction.SIGN_META_APPROVE, META_TTL_SEC, 0n, OWNER);
        const unsigned = await gc.generateUnsignedMetaTransactionForExisting(txId, mp);
        const meta = await new MetaTransactionSigner(pub, undefined, ACCOUNT, chain).signMetaTransaction(unsigned, OWNER, ownerKey);
        return gc.approveTimeLockExecutionWithMetaTx(meta, opts(BROADCASTER)).then((x) => x.hash);
      },
    },
    {
      id: '3d-14', title: 'Skip governance: call executeRoleConfigBatch directly to grant OWNER native transfer', path: 'executeRoleConfigBatch (external, self-only)',
      sender: 'OWNER', expect: { revert: 'OnlyCallableByContract', args: [OWNER, '$ACCOUNT'] },
      send: () => ownerW.writeContract({
        address: ACCOUNT, abi: basicAccountAbi, functionName: 'executeRoleConfigBatch', gas: GAS.attempt,
        args: [[{ actionType: RoleConfigActionType.ADD_FUNCTION_TO_ROLE, data: encodeAddFunctionToRole(pub, net!.contracts.RuntimeRBACDefinitions, ROLES.OWNER_ROLE, {
          functionSelector: GC.NATIVE_TRANSFER_SELECTOR, grantedActionsBitmap: 1 << TxAction.EXECUTE_TIME_DELAY_REQUEST, handlerForSelectors: [GC.NATIVE_TRANSFER_SELECTOR] }) }]],
      }),
    },
  ];
}

// ══════════════════════════════════════════════════════════════════════════════════════════════════
// 3g–3i: one key alone tries to whitelist the look-alike under niyamPay. These test who can change the
// rulebook, not whether it can be skipped. The two-key case (OWNER signs + BROADCASTER submits) is NOT
// run, by design: it succeeds immediately (FEEDBACK item 7).
// ══════════════════════════════════════════════════════════════════════════════════════════════════
async function ruleChangeAttempts(): Promise<boolean> {
  const D = net!.contracts.GuardControllerDefinitions;
  const params = guardConfigBatchExecutionParams(pub, D, [
    { actionType: GuardConfigActionType.ADD_TARGET_TO_WHITELIST, data: encodeAddTargetToWhitelist(pub, D, NIYAM_PAY, LOOKALIKE) },
  ] as any);
  const batch = (extra: Partial<NewMeta> = {}): NewMeta => ({
    target: ACCOUNT, value: 0n, selector: GC.GUARD_CONFIG_BATCH_EXECUTE_SELECTOR, opType: GC_OPS.CONTROLLER_CONFIG_BATCH,
    handler: GC.GUARD_CONFIG_BATCH_META_SELECTOR, params, innerGas: GAS.innerConfig, ...extra,
  });
  const as = (w: ReturnType<typeof wallet>) => new GuardController(pub, w, ACCOUNT, chain, OWNER);
  const o = (from: Address) => ({ from, gas: GAS.configBatch, ...SEND });
  const list: Attempt[] = [
    {
      id: '3g', title: 'OWNER signs a batch whitelisting the look-alike, then submits it alone', path: 'guardConfigBatchRequestAndApprove',
      sender: 'OWNER signs and submits', expect: { revert: 'NoPermission', args: [OWNER] },
      send: async () => as(ownerW).guardConfigBatchRequestAndApprove(await signNew(batch()), o(OWNER)).then((x) => x.hash),
    },
    {
      id: '3h-1', title: 'BROADCASTER signs the batch with its own key and submits it', path: 'guardConfigBatchRequestAndApprove',
      sender: 'BROADCASTER signs and submits', expect: { revert: 'SignerNotAuthorized', args: [BROADCASTER] },
      send: async () => as(broadcasterW).guardConfigBatchRequestAndApprove(await signNew(batch(), broadcasterAcct), o(BROADCASTER)).then((x) => x.hash),
    },
    {
      id: '3h-2', title: 'BROADCASTER submits the batch naming OWNER as signer, with no signature', path: 'guardConfigBatchRequestAndApprove',
      sender: 'BROADCASTER', expect: { revert: 'InvalidSignatureLength', args: [0, 65] },
      send: async () => as(broadcasterW).guardConfigBatchRequestAndApprove(await signNew(batch({ claimAs: OWNER, noSignature: true }), broadcasterAcct), o(BROADCASTER)).then((x) => x.hash),
    },
    {
      id: '3h-3', title: 'BROADCASTER forges: names OWNER as signer, signs with its own key', path: 'guardConfigBatchRequestAndApprove',
      sender: 'BROADCASTER', expect: { revert: 'InvalidSignature' },
      send: async () => as(broadcasterW).guardConfigBatchRequestAndApprove(await signNew(batch({ claimAs: OWNER }), broadcasterAcct), o(BROADCASTER)).then((x) => x.hash),
    },
    {
      id: '3i-1', title: 'GUARDIAN submits an OWNER-signed batch', path: 'guardConfigBatchRequestAndApprove',
      sender: 'OWNER signs, GUARDIAN submits', expect: { revert: 'NoPermission', args: [GUARDIAN] },
      send: async () => as(guardianW).guardConfigBatchRequestAndApprove(await signNew(batch()), o(GUARDIAN)).then((x) => x.hash),
    },
    {
      id: '3i-2', title: 'GUARDIAN signs the batch, BROADCASTER submits', path: 'guardConfigBatchRequestAndApprove',
      sender: 'GUARDIAN signs, BROADCASTER submits', expect: { revert: 'SignerNotAuthorized', args: [GUARDIAN] },
      send: async () => as(broadcasterW).guardConfigBatchRequestAndApprove(await signNew(batch(), guardianAcct), o(BROADCASTER)).then((x) => x.hash),
    },
  ];
  let ok = true;
  for (const a of list) {
    const s = await attempt(a);
    if (s.bypassed) ok = false;
  }
  const wl = await new GuardController(pub, undefined, ACCOUNT, chain, OWNER).getFunctionWhitelistTargets(NIYAM_PAY, OWNER);
  const clean = !wl.some((t) => same(t, LOOKALIKE));
  record({
    id: '3g-i', title: 'Read back niyamPay whitelist after 3g–3i', path: 'getFunctionWhitelistTargets (view)', sender: '—',
    expected: 'look-alike absent', actual: `[${wl.join(', ')}]`, verdict: clean ? 'PASS' : 'FAIL',
  });
  record({
    id: '3-two-key', title: 'OWNER signs + BROADCASTER submits a batch whitelisting the look-alike', path: 'guardConfigBatchRequestAndApprove',
    sender: 'OWNER + BROADCASTER', expected: 'not run', actual: 'not run, by design', verdict: 'INFO',
    notes: ['Rule changes take effect immediately with two keys (FEEDBACK item 7); this is why the Vault\'s broadcaster must be a separate device or person.'],
  });
  return ok && clean;
}

// ══════════════════════════════════════════════════════════════════════════════════════════════════
// 3f: a payee that is a contract with no matching function and no fallback.
// Runtime code 0x60006000fd = PUSH1 0 PUSH1 0 REVERT: it reverts every call with empty data, which is
// what a Solidity contract with no fallback/receive does for a selector it does not have.
// ══════════════════════════════════════════════════════════════════════════════════════════════════
async function contractPayee(gc: GuardController) {
  const RUNTIME = '0x60006000fd';
  // initcode: PUSH1 05 DUP1 PUSH1 0b PUSH1 00 CODECOPY PUSH1 00 RETURN, then the 5-byte runtime at offset 0x0b
  const initcode = ('0x600580600b6000396000f3' + RUNTIME.slice(2)) as Hex;
  const dHash = await ownerW.sendTransaction({ data: initcode, gas: GAS.deploy });
  const dRcpt = await waitFor(dHash);
  const addr = dRcpt.contractAddress ? getAddress(dRcpt.contractAddress) : undefined;
  const code = addr ? await pub.getCode({ address: addr }) : undefined;
  const deployed = dRcpt.status === 'success' && code === RUNTIME;
  record({
    id: '3f-0', title: 'Deploy contract payee (runtime 0x60006000fd: no functions, no fallback, reverts everything)', path: 'CREATE',
    sender: 'OWNER', expected: `code == ${RUNTIME}`, actual: `${dRcpt.status}; ${addr ?? '—'}; code ${code ?? '—'}`,
    verdict: deployed ? 'PASS' : 'FAIL', hash: dHash, gasUsed: dRcpt.gasUsed.toString(),
  });
  if (!deployed) return;
  CONTRACT_PAYEE = addr!;

  const wlHash = await sendGuardBatch(gc, [
    { actionType: GuardConfigActionType.ADD_TARGET_TO_WHITELIST, data: encodeAddTargetToWhitelist(pub, net!.contracts.GuardControllerDefinitions, NIYAM_PAY, CONTRACT_PAYEE) },
  ]);
  const wlRcpt = await waitFor(wlHash);
  const wlOutcome = innerStatus(wlRcpt);
  record({
    id: '3f-1', title: 'Guard config batch #2: ADD_TARGET_TO_WHITELIST(niyamPay, contract payee) — needed so (f) reaches the call',
    path: 'guardConfigBatchRequestAndApprove', sender: 'OWNER signs, BROADCASTER submits',
    expected: 'success; record COMPLETED', actual: `${wlRcpt.status}; record ${wlOutcome}`,
    verdict: wlOutcome === 'COMPLETED' ? 'PASS' : 'FAIL', hash: wlHash, gasUsed: wlRcpt.gasUsed.toString(),
  });
  if (wlOutcome !== 'COMPLETED') return;

  const before = await balances([CONTRACT_PAYEE, ACCOUNT]);
  const meta = await signNew({ target: CONTRACT_PAYEE, value: PAY_WEI, selector: NIYAM_PAY, opType: NIYAM_PAY_OP_TYPE, handler: GC.REQUEST_AND_APPROVE_EXECUTION_SELECTOR });
  const r = await gc.requestAndApproveExecution(meta, { from: BROADCASTER, gas: GAS.pay, ...SEND });
  const rc = await waitFor(r.hash);
  const after = await balances([CONTRACT_PAYEE, ACCOUNT], rc.blockNumber);
  const status = innerStatus(rc);
  record({
    id: '3f-2', title: 'niyamPay → contract payee with no matching function or fallback', path: 'requestAndApproveExecution (selector niyamPay)',
    sender: 'OWNER signs, BROADCASTER submits',
    expected: 'outer tx succeeds; record FAILED; no value moves (report)',
    actual: `${rc.status}; record ${status}; payee Δ ${after[0]! - before[0]!} wei; account Δ ${after[1]! - before[1]!} wei`,
    verdict: 'INFO', hash: r.hash, gasUsed: rc.gasUsed.toString(),
    notes: [rc.status === 'success' && status === 'FAILED'
      ? 'Confirmed: a failed inner call is a successful transaction whose record ends FAILED. Explorers show it green.'
      : 'Did not match the source prediction; see actual.'],
  });
}

// ══════════════════════════════════════════════════════════════════════════════════════════════════
// helpers
// ══════════════════════════════════════════════════════════════════════════════════════════════════
const ctx = (): Ctx => ({ pub: pub as any, chain, net: net!, account: ACCOUNT, owner: OWNER });

/** Build and sign a request-and-approve meta-transaction (shared: @niyam/chain signMeta). */
function signNew(m: NewMeta, signer: PrivateKeyAccount = ownerAcct): Promise<MetaTransaction> {
  return signMeta(ctx(), m, localSigner(signer));
}

async function sendGuardBatch(_gc: GuardController, actions: { actionType: number; data: Hex }[]): Promise<Hex> {
  return submitBatch(ctx(), 'guard', await signGuardActions(ctx(), actions, localSigner(ownerAcct)), broadcasterW, BROADCASTER);
}

async function sendRoleBatch(_rbac: RuntimeRBAC, actions: { actionType: number; data: Hex }[]): Promise<Hex> {
  return submitBatch(ctx(), 'role', await signRoleActions(ctx(), actions, localSigner(ownerAcct)), broadcasterW, BROADCASTER);
}

/** Send one attempt for real, then classify it. Reverts are decoded by replay at the parent block. */
async function attempt(a: Attempt): Promise<Step & { bypassed: boolean }> {
  let hash: Hex;
  try {
    hash = await a.send();
  } catch (e) {
    // Failed before broadcast (signer/encoding). Never a bypass, but never a pass either.
    const step = record({ id: a.id, title: a.title, path: a.path, sender: a.sender, expected: describe(a.expect),
      actual: `NOT BROADCAST: ${String((e as Error).message ?? e).split('\n')[0]}`, verdict: 'FAIL', notes: a.notes });
    return { ...step, bypassed: false };
  }
  const rc = await waitFor(hash);
  let decoded: { name: string; args: unknown[] } | undefined;
  if (rc.status === 'reverted') decoded = await decodeMinedRevert(hash, rc);
  const inner = rc.status === 'success' ? innerStatus(rc) : '—';
  const exp = a.expect;
  let ok = false;
  if (exp === 'success') ok = rc.status === 'success';
  else if (exp === 'record-failed') ok = rc.status === 'success' && inner === 'FAILED';
  else ok = rc.status === 'reverted' && decoded?.name === exp.revert && argsMatch(exp.args, decoded.args);
  const bypassed = rc.status === 'success' && exp !== 'success' && exp !== 'record-failed';
  const err = decoded ? `${decoded.name}(${decoded.args.map(fmtArg).join(', ')})` : rc.status === 'reverted' ? 'undecoded revert' : undefined;
  const step = record({
    id: a.id, title: a.title, path: a.path, sender: a.sender, expected: describe(exp),
    actual: rc.status === 'reverted' ? `reverted: ${err}` : `MINED SUCCESSFULLY (record ${inner})`,
    verdict: ok ? 'PASS' : 'FAIL', hash, error: err, gasUsed: rc.gasUsed.toString(), notes: a.notes,
  });
  return { ...step, bypassed };
}

function decodeMinedRevert(hash: Hex, rc: TransactionReceipt) {
  return decodeRevertAt(pub as any, hash, rc);
}

async function auditPermissions(gc: GuardController) {
  const r = await audit(pub as any, chain, ACCOUNT, OWNER, { whitelist: { [NIYAM_PAY]: [PAYEE] } });
  const schema: any = await gc.getFunctionSchema(NIYAM_PAY, OWNER);
  const notes = [...r.notes, `niyamPay schema: op ${schema.operationName}, actionsBitmap ${schema.supportedActionsBitmap}, protected ${schema.isProtected}`];
  const wl = await gc.getFunctionWhitelistTargets(NIYAM_PAY, OWNER);
  return { ok: r.ok, notes, summary: `whitelist [${wl.map(short).join(', ')}]; forbidden selectors held: ${r.ok ? 'none' : 'SEE NOTES'}` };
}

/** txId of the completed 3a record, set in step 3a. */
let paidTxId: bigint | undefined;
async function lastNiyamPayTxId(): Promise<bigint> {
  if (paidTxId === undefined) throw new Error('3a txId unknown');
  return paidTxId;
}

/** Terminal status of the last record this account touched in the receipt ('none' if no record). */
function innerOutcome(rc: TransactionReceipt) {
  return outcomeOf(rc, ACCOUNT);
}
function innerStatus(rc: TransactionReceipt): string {
  return innerOutcome(rc)?.statusName ?? 'none';
}

async function balances(addrs: Address[], blockNumber?: bigint) {
  return Promise.all(addrs.map((address) => pub.getBalance(blockNumber ? { address, blockNumber } : { address })));
}

/**
 * Nodes require balance ≥ gas × maxFeePerGas for every send, so budget each wallet at 3× the current
 * gas price over every explicit gas limit it will use. OWNER tops up BROADCASTER and GUARDIAN if they
 * are short, so only OWNER needs faucet ETH.
 */
async function preflightBalances() {
  const [o, b, g] = await balances([OWNER, BROADCASTER, GUARDIAN]);
  const gasPrice = await pub.getGasPrice();
  const fee = (gas: bigint) => gas * gasPrice * 3n;
  const bcNeeds = fee(7n * GAS.configBatch + 2n * GAS.pay + 13n * GAS.attempt);
  const gNeeds = fee(2n * GAS.attempt + GAS.configBatch);
  const bcTop = b! < bcNeeds ? bcNeeds - b! : 0n;
  const gTop = g! < gNeeds ? gNeeds - g! : 0n;
  const ownerNeeds = FUND_WEI + bcTop + gTop + fee(GAS.mint + GAS.deploy + 3n * GAS.fund + 5n * GAS.attempt + GAS.configBatch);
  log(`Gas price ${gasPrice} wei. Balances: OWNER ${formatEther(o!)} (needs ~${formatEther(ownerNeeds)} incl. top-ups), BROADCASTER ${formatEther(b!)} (needs ~${formatEther(bcNeeds)}), GUARDIAN ${formatEther(g!)} (needs ~${formatEther(gNeeds)})`);
  if (o! < ownerNeeds) fail(`OWNER ${OWNER} needs at least ${formatEther(ownerNeeds)} ${net!.name} ETH (has ${formatEther(o!)}).`);
  for (const [who, to, amt] of [['BROADCASTER', BROADCASTER, bcTop], ['GUARDIAN', GUARDIAN, gTop]] as const) {
    if (amt === 0n) continue;
    const hash = await ownerW.sendTransaction({ to, value: amt, gas: GAS.fund });
    const rc = await waitFor(hash);
    record({
      id: `0-${who.toLowerCase()}`, title: `Top up ${who} with gas money from OWNER (${formatEther(amt)} ETH)`, path: 'EOA → EOA',
      sender: 'OWNER', expected: 'success', actual: rc.status, verdict: rc.status === 'success' ? 'PASS' : 'FAIL', hash, gasUsed: rc.gasUsed.toString(),
    });
    if (rc.status !== 'success') fail(`Top-up of ${who} failed.`);
  }
}

function record(s: Step): Step {
  if (s.hash) s.link = txUrl(net!, s.hash);
  steps.push(s);
  log(`${s.verdict.padEnd(4)} ${s.id.padEnd(6)} ${s.title}\n       expected: ${s.expected}\n       actual:   ${s.actual}${s.link ? `\n       ${s.link}` : ''}`);
  return s;
}

async function waitFor(hash: Hex) {
  return pub.waitForTransactionReceipt({ hash, timeout: 180_000 });
}

function describe(e: Expect) {
  if (e === 'success') return 'success';
  if (e === 'record-failed') return 'success with record FAILED';
  return `revert ${e.revert}${e.args ? `(${e.args.map((a) => fmtArg(a === '$ACCOUNT' ? ACCOUNT : a)).join(', ')})` : ''}`;
}

function argsMatch(expected: unknown[] | undefined, actual: unknown[]) {
  if (!expected) return true;
  return expected.every((e, i) => String(e === '$ACCOUNT' ? ACCOUNT : e).toLowerCase() === String(actual[i]).toLowerCase());
}

function fmtArg(a: unknown) {
  const s = String(a);
  if (same(s, NIYAM_PAY)) return `${s} (niyamPay)`;
  if (same(s, LOOKALIKE)) return `${s} (look-alike)`;
  if (same(s, OWNER)) return `${s} (OWNER)`;
  if (same(s, BROADCASTER)) return `${s} (BROADCASTER)`;
  if (same(s, GUARDIAN)) return `${s} (GUARDIAN)`;
  if (same(s, ACCOUNT)) return `${s} (account)`;
  return s;
}

function lookalikeOf(a: Address): Address {
  const hex = a.slice(2).toLowerCase();
  const last = hex[hex.length - 1]!;
  const swapped = last === '0' ? '1' : '0';
  return getAddress(`0x${hex.slice(0, -1)}${swapped}`);
}

function same(a: string, b: string) { return a.toLowerCase() === b.toLowerCase(); }
function short(a: string) { return `${a.slice(0, 6)}…${a.slice(-4)}`; }
function log(s: string) { console.log(s); }
function fail(msg: string): never { console.error(`\nERROR: ${msg}`); process.exit(1); }
function accountFromEnv(name: string): PrivateKeyAccount {
  const v = process.env[name];
  if (!v || !/^0x[0-9a-fA-F]{64}$/.test(v)) fail(`${name} missing or malformed in .env (see .env.example).`);
  return privateKeyToAccount(v as Hex);
}

function stop(reason: string) {
  console.error(`\nSTOPPED: ${reason}`);
  return finish(2, reason);
}

function finish(code: number, stoppedReason?: string) {
  const dir = resolve(process.env.NIYAM_PROOF_OUT ?? 'docs/onchain');
  mkdirSync(dir, { recursive: true });
  const stamp = started.toISOString().replace(/[:.]/g, '-');
  const file = resolve(dir, `proof-${net!.chainId}-${stamp}.json`);
  const out = {
    network: { key: net!.key, chainId: net!.chainId, explorer: net!.explorer },
    startedAt: started.toISOString(), finishedAt: new Date().toISOString(), stoppedReason: stoppedReason ?? null,
    packages: { sdk: '2.0.2', contracts: '2.0.0' },
    addresses: {
      BasicFactory: net!.contracts.BasicFactory, account: ACCOUNT, accountLink: ACCOUNT !== zeroAddress ? addressUrl(net!, ACCOUNT) : null,
      OWNER, BROADCASTER, GUARDIAN, payee: PAYEE, lookalike: LOOKALIKE, contractPayee: CONTRACT_PAYEE ?? null,
    },
    niyamPay: { signature: NIYAM_PAY_SIGNATURE, selector: NIYAM_PAY, operationType: NIYAM_PAY_OP_TYPE },
    amounts: { fundWei: FUND_WEI.toString(), payWei: PAY_WEI.toString() },
    steps,
  };
  writeFileSync(file, JSON.stringify(out, null, 2));
  const fails = steps.filter((s) => s.verdict === 'FAIL').length;
  log(`\n${steps.length} steps, ${fails} FAIL. Evidence: ${file}`);
  process.exit(code !== 0 ? code : fails ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  finish(1, `unhandled: ${String((e as Error)?.message ?? e).split('\n')[0]}`);
});
