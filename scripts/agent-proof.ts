/**
 * A governed agent on Base Sepolia: "Your agent can ask. Only you can pay." (ENFORCEMENT_FINDINGS §10)
 *
 * The user's own agent holds ONE custom role, AGENT_REQUESTER, with a single permission: EXECUTE_TIME_DELAY_REQUEST
 * on niyamPay (plus the same action on the executeWithTimeLock handler, which the engine checks too:
 * EngineBlox.sol:2444-2450). It never holds Owner, Broadcaster or Recovery. Niyam holds no key here either: the agent
 * key is the user's; Niyam only writes the rules that confine it.
 *
 *   pnpm agent-proof -- --record      # mint, configure, read back, A1–A7, A9; evidence in docs/onchain/
 *   pnpm agent-proof approve -- --record   # after A1's releaseTime: the owner approves A1 → COMPLETED (A8)
 *
 * Keys come from .env (OWNER, VAULT_BROADCASTER, GUARDIAN, AGENT *_PRIVATE_KEY). Prints addresses and hashes only.
 * Base Sepolia (84532) only.
 */
import { createPublicClient, createWalletClient, http, getAddress, formatEther, keccak256, toBytes, type Address, type Hex, type TransactionReceipt } from 'viem';
import { privateKeyToAccount, type PrivateKeyAccount } from 'viem/accounts';
import { baseSepolia } from 'viem/chains';
import {
  GuardController, txIdFromReceipt, GuardConfigActionType, RoleConfigActionType,
  encodeRegisterFunction, encodeAddTargetToWhitelist, encodeCreateRole, encodeAddWallet, encodeRevokeWallet, encodeAddFunctionToRole,
  roleConfigBatchExecutionParams,
} from '@bloxchain/sdk';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { NETWORKS, rpcUrl, txUrl, addressUrl, VAULT_MIN_TIMELOCK_SEC } from '@niyam/config';
import { NIYAM_PAY_SIGNATURE, NIYAM_PAY_OPERATION, PROFILES } from '@niyam/encoder';
import {
  GAS, SEND, ROLES, NIYAM_PAY_SELECTOR, NIYAM_PAY_OP_TYPE, GC, RBAC, RBAC_OPS, TxAction, signMeta, signGuardActions, signRoleActions, submitBatch,
  mintAccount, readRoles, innerStatus, recordOf, auditPermissions, decodeMinedRevert, localSigner, type Ctx,
} from '@niyam/chain';

const net = NETWORKS['base-sepolia'];
const chain = baseSepolia;
const argv = process.argv.slice(2);
const SUB = argv[0] === 'approve' ? 'approve' : 'run';
const RECORD = argv.includes('--record');
const PAY_WEI = 10_000_000_000_000n; // 0.00001 ETH
export const AGENT_ROLE_NAME = 'AGENT_REQUESTER';
const AGENT_ROLE = keccak256(toBytes(AGENT_ROLE_NAME)); // EngineBlox.createRole: keccak256(bytes(roleName))
const bit = (...a: number[]) => a.reduce((s, x) => s | (1 << x), 0);
const REQUEST_ONLY = bit(TxAction.EXECUTE_TIME_DELAY_REQUEST);
const STATUS: Record<number, string> = { 0: 'UNDEFINED', 1: 'PENDING', 2: 'EXECUTING', 3: 'PROCESSING_PAYMENT', 4: 'CANCELLED', 5: 'COMPLETED', 6: 'FAILED', 7: 'REJECTED' };

// ── keys: addresses only ever leave this block ───────────────────────────────────────────────────
if (existsSync('.env')) process.loadEnvFile('.env');
const ownerAcct = key('OWNER_PRIVATE_KEY'), vbAcct = key('VAULT_BROADCASTER_PRIVATE_KEY'), guardianAcct = key('GUARDIAN_PRIVATE_KEY'), agentAcct = key('AGENT_PRIVATE_KEY');
const OWNER = ownerAcct.address, VAULT_BROADCASTER = vbAcct.address, GUARDIAN = guardianAcct.address, AGENT = agentAcct.address;
if (new Set([OWNER, VAULT_BROADCASTER, GUARDIAN, AGENT].map((a) => a.toLowerCase())).size !== 4) fail('OWNER, VAULT_BROADCASTER, GUARDIAN and AGENT must be four different keys.');
for (const n of ['SPEND_BROADCASTER_PRIVATE_KEY', 'BROADCASTER_PRIVATE_KEY']) {
  const v = process.env[n];
  if (v && /^0x[0-9a-fA-F]{64}$/.test(v) && same(privateKeyToAccount(v as Hex).address, AGENT)) fail(`AGENT must differ from ${n}.`);
}

// The payee and look-alike of the on-chain proof (§7): the same pair, so every refusal on the site is one story.
// Read from proof-data (the run the site shows), not "the newest proof file".
const proofData = JSON.parse(readFileSync('apps/web/app/proof-data.json', 'utf8'));
const PAYEE = getAddress(proofData.proofAccount.payee);
const LOOKALIKE = getAddress(proofData.proofAccount.lookalike);

const transport = http(rpcUrl(net), { timeout: 30_000, retryCount: 3 });
const pub = createPublicClient({ chain, transport });
const wallet = (a: PrivateKeyAccount) => createWalletClient({ chain, transport, account: a });
const ownerW = wallet(ownerAcct), vbW = wallet(vbAcct), agentW = wallet(agentAcct);
const opts = (from: Address, gas: bigint = GAS.request) => ({ from, gas, ...SEND });

type Expect = 'success' | { revert: string; args?: unknown[] };
interface Step { id: string; title: string; sender: string; expected: string; actual: string; verdict: 'PASS' | 'FAIL' | 'INFO'; hash?: Hex; link?: string; gasUsed?: string; [k: string]: unknown }
const steps: Step[] = [];
const started = new Date();
const out: Record<string, any> = {};
let ACCOUNT: Address;
const ctx = (): Ctx => ({ pub: pub as any, chain, net, account: ACCOUNT, owner: OWNER });

async function main() {
  if ((await pub.getChainId()) !== 84532) fail('RPC is not Base Sepolia (84532).');
  log(`Agent proof (${SUB}) — Base Sepolia — ${started.toISOString()}\nOWNER ${OWNER}\nVAULT_BROADCASTER ${VAULT_BROADCASTER}\nGUARDIAN ${GUARDIAN}\nAGENT ${AGENT}\npayee ${PAYEE}\nlook-alike ${LOOKALIKE}`);
  if (SUB === 'approve') return approveA1();

  // ── setup 1: mint the Agent Vault ────────────────────────────────────────────────────────────────
  const m = await mintAccount(pub as any, ownerW, net, chain, { owner: OWNER, broadcaster: VAULT_BROADCASTER, recovery: GUARDIAN, timeLockPeriodSec: BigInt(VAULT_MIN_TIMELOCK_SEC) });
  if (m.receipt.status !== 'success' || !m.account) return stop(`Mint failed (${m.receipt.status}).`, record({ id: 'S1-mint', title: 'Mint the Agent Vault', sender: 'OWNER', expected: 'success', actual: m.receipt.status, verdict: 'FAIL', hash: m.hash }));
  ACCOUNT = getAddress(m.account);
  const r = await readRoles(pub as any, chain, ACCOUNT, OWNER);
  const mintOk = same(r.owner, OWNER) && r.broadcasters.length === 1 && same(r.broadcasters[0]!, VAULT_BROADCASTER) && same(r.recovery, GUARDIAN) && r.timeLockPeriodSec === BigInt(VAULT_MIN_TIMELOCK_SEC);
  record({ id: 'S1-mint', title: `Mint the Agent Vault: cloneBlox(owner=OWNER, broadcaster=VAULT_BROADCASTER, recovery=GUARDIAN, timelock=${VAULT_MIN_TIMELOCK_SEC})`, sender: 'OWNER',
    expected: 'success; roles as asked', actual: `account ${ACCOUNT}; owner ${r.owner}; broadcaster ${r.broadcasters.join(',')}; recovery ${r.recovery}; timelock ${r.timeLockPeriodSec}`, verdict: mintOk ? 'PASS' : 'FAIL', hash: m.hash, gasUsed: m.receipt.gasUsed.toString() });
  out.account = { address: ACCOUNT, link: addressUrl(net, ACCOUNT), mintHash: m.hash, mintLink: txUrl(net, m.hash) };
  if (!mintOk) return stop('Minted account does not hold the expected roles.');

  // Fund: the account must hold A1's amount when the owner approves after releaseTime.
  {
    const hash = await ownerW.sendTransaction({ to: ACCOUNT, value: PAY_WEI, gas: GAS.deploy });
    const rc = await waitFor(hash);
    record({ id: 'S1-fund', title: `Fund the Agent Vault with ${formatEther(PAY_WEI)} ETH`, sender: 'OWNER', expected: 'success', actual: rc.status, verdict: rc.status === 'success' ? 'PASS' : 'FAIL', hash, gasUsed: rc.gasUsed.toString() });
    if (rc.status !== 'success') return stop('Funding failed.');
  }

  // ── setup 2: guard batch: register niyamPay (time-delay path), whitelist ONE payee ──────────────────
  const guard = [
    { actionType: GuardConfigActionType.REGISTER_FUNCTION, data: encodeRegisterFunction(undefined as never, undefined as never, NIYAM_PAY_SIGNATURE, NIYAM_PAY_OPERATION, PROFILES.vault.supported as never) as Hex },
    { actionType: GuardConfigActionType.ADD_TARGET_TO_WHITELIST, data: encodeAddTargetToWhitelist(undefined as never, undefined as never, NIYAM_PAY_SELECTOR, PAYEE) as Hex },
  ];
  if (!(await configBatch('S2-guard', 'guard', 'Guard batch: register niyamPay() for request/approve/cancel; whitelist the payee', guard))) return stop('Guard batch failed.');

  // ── setup 3: role batches: the owner keeps request/approve/cancel; the agent gets request only ─────
  const ownerGrant = [{ actionType: RoleConfigActionType.ADD_FUNCTION_TO_ROLE, data: encodeAddFunctionToRole(undefined as never, undefined as never, ROLES.OWNER, { functionSelector: NIYAM_PAY_SELECTOR, grantedActionsBitmap: PROFILES.vault.grants.OWNER!, handlerForSelectors: [NIYAM_PAY_SELECTOR] }) as Hex }];
  if (!(await configBatch('S3-owner', 'role', 'Role batch: OWNER may request, approve and cancel niyamPay (the Vault profile)', ownerGrant))) return stop('Owner grant failed.');
  const agentRole = [
    { actionType: RoleConfigActionType.CREATE_ROLE, data: encodeCreateRole(undefined as never, undefined as never, AGENT_ROLE_NAME, 1n) as Hex },
    { actionType: RoleConfigActionType.ADD_WALLET, data: encodeAddWallet(undefined as never, undefined as never, AGENT_ROLE, AGENT) as Hex },
    { actionType: RoleConfigActionType.ADD_FUNCTION_TO_ROLE, data: encodeAddFunctionToRole(undefined as never, undefined as never, AGENT_ROLE, { functionSelector: NIYAM_PAY_SELECTOR, grantedActionsBitmap: REQUEST_ONLY, handlerForSelectors: [NIYAM_PAY_SELECTOR] }) as Hex },
    { actionType: RoleConfigActionType.ADD_FUNCTION_TO_ROLE, data: encodeAddFunctionToRole(undefined as never, undefined as never, AGENT_ROLE, { functionSelector: GC.EXECUTE_WITH_TIMELOCK_SELECTOR, grantedActionsBitmap: REQUEST_ONLY, handlerForSelectors: [GC.EXECUTE_WITH_TIMELOCK_SELECTOR] }) as Hex },
  ];
  if (!(await configBatch('S3-agent', 'role', `Role batch: create ${AGENT_ROLE_NAME} (max 1 wallet), add AGENT, grant EXECUTE_TIME_DELAY_REQUEST on niyamPay and on the executeWithTimeLock handler — nothing else`, agentRole, 2_500_000n, 3_200_000n))) return stop('Agent role batch failed.');

  // ── setup 4: read back ──────────────────────────────────────────────────────────────────────────
  {
    const gc = new GuardController(pub as any, undefined, ACCOUNT, chain, OWNER);
    const walletRoles = (await gc.getWalletRoles(AGENT, OWNER)) as Hex[];
    const perms: any[] = await gc.getActiveRolePermissions(AGENT_ROLE, OWNER);
    const permList = perms.map((p) => ({ selector: String(p.functionSelector).toLowerCase(), bitmap: Number(p.grantedActionsBitmap) }));
    const want = [{ selector: NIYAM_PAY_SELECTOR.toLowerCase(), bitmap: REQUEST_ONLY }, { selector: GC.EXECUTE_WITH_TIMELOCK_SELECTOR.toLowerCase(), bitmap: REQUEST_ONLY }];
    const permsOk = permList.length === 2 && want.every((w) => permList.some((p) => p.selector === w.selector && p.bitmap === w.bitmap));
    const rolesOk = walletRoles.length === 1 && same(walletRoles[0]!, AGENT_ROLE);
    const notProtected = await Promise.all(Object.values(ROLES).map(async (role) => ((await gc.getAuthorizedWallets(role, OWNER)) as Address[]).every((w) => !same(w, AGENT))));
    const audit = await auditPermissions(pub as any, chain, ACCOUNT, OWNER, { whitelist: { [NIYAM_PAY_SELECTOR]: [PAYEE] } });
    const tl = (await readRoles(pub as any, chain, ACCOUNT, OWNER)).timeLockPeriodSec;
    const ok = rolesOk && permsOk && notProtected.every(Boolean) && audit.ok && tl === 86_400n;
    record({ id: 'S4-read', title: 'Read back: AGENT holds only AGENT_REQUESTER; its only grants are request on niyamPay and on the request handler; no Owner/Broadcaster/Recovery; payee whitelisted; no role holds native transfer/transfer/transferFrom/approve; time lock 1 day',
      sender: 'read (as OWNER)', expected: 'all hold', actual: `agent roles [${walletRoles.join(', ')}]; ${AGENT_ROLE_NAME} grants ${JSON.stringify(permList)}; in a system role: ${notProtected.some((x) => !x)}; ${audit.notes.join(' | ')}; timelock ${tl}`, verdict: ok ? 'PASS' : 'FAIL' });
    out.readBack = { agentRoles: walletRoles, agentRoleHash: AGENT_ROLE, agentRoleGrants: permList, inSystemRole: notProtected.some((x) => !x), audit: audit.notes, timeLockSec: tl.toString(), ok };
    if (!ok) return stop('Read-back did not match.');
  }

  // ── A1 first, so its one-day clock starts as early as possible ──────────────────────────────────
  const agentGc = new GuardController(pub as any, agentW, ACCOUNT, chain, OWNER);
  const a1 = await requestClock('A1', `Your agent requests niyamPay → the listed payee, ${formatEther(PAY_WEI)} ETH`, PAYEE);
  if (!a1) return stop('A1 did not start a PENDING record.');
  out.a1 = a1;

  // ── what the agent cannot do ────────────────────────────────────────────────────────────────────
  const tries: { id: string; title: string; expect: Expect; send: () => Promise<Hex> }[] = [
    { id: 'A2', title: 'Your agent requests niyamPay → a one-character look-alike of the payee', expect: { revert: 'TargetNotWhitelisted', args: [LOOKALIKE, NIYAM_PAY_SELECTOR] },
      send: async () => (await agentGc.executeWithTimeLock(LOOKALIKE, PAY_WEI, NIYAM_PAY_SELECTOR, '0x', GAS.innerCall, NIYAM_PAY_OP_TYPE, opts(AGENT))).hash },
    { id: 'A3', title: 'Your agent tries to approve A1 (approveTimeLockExecution)', expect: { revert: 'NoPermission', args: [AGENT] },
      send: async () => (await agentGc.approveTimeLockExecution(BigInt(a1.txId), opts(AGENT))).hash },
    { id: 'A4', title: 'Your agent tries to cancel A1 (cancelTimeLockExecution)', expect: { revert: 'NoPermission', args: [AGENT] },
      send: async () => (await agentGc.cancelTimeLockExecution(BigInt(a1.txId), opts(AGENT))).hash },
    { id: 'A5', title: 'Your agent tries to change the rules: signs and submits a role batch granting itself approve on niyamPay', expect: { revert: 'NoPermission', args: [AGENT] },
      send: async () => {
        const actions = [{ actionType: RoleConfigActionType.ADD_FUNCTION_TO_ROLE, data: encodeAddFunctionToRole(undefined as never, undefined as never, AGENT_ROLE, { functionSelector: NIYAM_PAY_SELECTOR, grantedActionsBitmap: bit(TxAction.EXECUTE_TIME_DELAY_APPROVE), handlerForSelectors: [NIYAM_PAY_SELECTOR] }) as Hex }];
        const params = roleConfigBatchExecutionParams(pub as any, net.contracts.RuntimeRBACDefinitions, actions as any);
        const meta = await signMeta(ctx(), { target: ACCOUNT, value: 0n, selector: RBAC.ROLE_CONFIG_BATCH_EXECUTE_SELECTOR, opType: RBAC_OPS.ROLE_CONFIG_BATCH, handler: RBAC.ROLE_CONFIG_BATCH_META_SELECTOR, params, innerGas: GAS.innerConfig, skipOnchainUnsigned: true }, localSigner(agentAcct));
        return submitBatch(ctx(), 'role', meta, agentW, AGENT);
      } },
    { id: 'A6', title: 'Your agent tries to send ETH straight out of the account (native transfer request)', expect: { revert: 'NoPermission', args: [AGENT] },
      send: async () => (await agentGc.executeWithTimeLock(AGENT, PAY_WEI, GC.NATIVE_TRANSFER_SELECTOR, '0x', GAS.innerCall, keccak256(toBytes('NATIVE_TRANSFER')), opts(AGENT))).hash },
  ];
  for (const t of tries) {
    const s = await attempt(t.id, t.title, 'AGENT', t.expect, t.send);
    if (s.bypassed) return stop(`${t.id} did not revert: a real finding. Stopped.`);
  }

  // ── A7: the agent asks again; the owner says no ────────────────────────────────────────────────
  const a7 = await requestClock('A7', 'Your agent requests a second niyamPay → the payee', PAYEE);
  if (!a7) return stop('A7 did not start a PENDING record.');
  {
    const res = await new GuardController(pub as any, ownerW, ACCOUNT, chain, OWNER).cancelTimeLockExecution(BigInt(a7.txId), opts(OWNER));
    const rc = await waitFor(res.hash);
    const rec = await recordOf(pub as any, chain, ACCOUNT, BigInt(a7.txId), OWNER);
    const ok = rc.status === 'success' && rec.status === 4;
    record({ id: 'A7-cancel', title: `The owner cancels A7 (txId ${a7.txId})`, sender: 'OWNER', expected: 'success; record CANCELLED', actual: `${rc.status}; record ${STATUS[rec.status]}`, verdict: ok ? 'PASS' : 'FAIL', hash: res.hash, gasUsed: rc.gasUsed.toString() });
    out.a7 = { ...a7, cancelHash: res.hash, cancelLink: txUrl(net, res.hash), finalStatus: STATUS[rec.status] };
  }

  // ── A9: the owner removes the agent; its next request is refused ──────────────────────────────────
  {
    const revoke = [{ actionType: RoleConfigActionType.REVOKE_WALLET, data: encodeRevokeWallet(undefined as never, undefined as never, AGENT_ROLE, AGENT) as Hex }];
    if (await configBatch('A9-revoke', 'role', `Role batch: the owner removes AGENT from ${AGENT_ROLE_NAME}`, revoke)) {
      const roles = (await new GuardController(pub as any, undefined, ACCOUNT, chain, OWNER).getWalletRoles(AGENT, OWNER)) as Hex[];
      record({ id: 'A9-read', title: 'Read back: AGENT holds no role', sender: 'read (as OWNER)', expected: 'no roles', actual: `[${roles.join(', ')}]`, verdict: roles.length === 0 ? 'PASS' : 'FAIL' });
      const s = await attempt('A9', 'After removal, your agent requests niyamPay → the listed payee again', 'AGENT', { revert: 'NoPermission', args: [AGENT] },
        async () => (await agentGc.executeWithTimeLock(PAYEE, PAY_WEI, NIYAM_PAY_SELECTOR, '0x', GAS.innerCall, NIYAM_PAY_OP_TYPE, opts(AGENT))).hash);
      if (s.bypassed) return stop('A9: a removed agent could still request. Stopped.');
    }
  }
  return finish(0);
}

/** A8: the owner approves A1 after its releaseTime → COMPLETED, payee +amount. Reads A1 from the latest evidence. */
async function approveA1() {
  const file = latest('agent-proof-84532-');
  const ev = JSON.parse(readFileSync(resolve('docs/onchain', file), 'utf8'));
  ACCOUNT = getAddress(ev.account.address);
  const txId = BigInt(ev.a1.txId);
  const rec = await recordOf(pub as any, chain, ACCOUNT, txId, OWNER);
  out.source = file;
  out.account = ev.account;
  const now = BigInt(Math.floor(Date.now() / 1000));
  if (rec.status !== 1) return stop(`A1 (txId ${txId}) is ${STATUS[rec.status]}, not PENDING: nothing to approve.`);
  if (now < rec.releaseTime) return stop(`A1 releases at ${iso(rec.releaseTime)}; it is ${iso(now)}. Nothing was sent.`);
  const before = await pub.getBalance({ address: rec.target });
  const res = await new GuardController(pub as any, ownerW, ACCOUNT, chain, OWNER).approveTimeLockExecution(txId, opts(OWNER, GAS.pay));
  const rc = await waitFor(res.hash);
  const delta = (await pub.getBalance({ address: rec.target, blockNumber: rc.blockNumber })) - before;
  const status = rc.status === 'success' ? innerStatus(rc, ACCOUNT) : 'REVERTED';
  const ok = status === 'COMPLETED' && delta === rec.value;
  record({ id: 'A8', title: `The owner approves A1 (txId ${txId}) after its releaseTime`, sender: 'OWNER', expected: `success; record COMPLETED; payee +${rec.value} wei`,
    actual: `${rc.status}; record ${status}; payee +${delta} wei${rc.status === 'reverted' ? `; ${(await decodeMinedRevert(pub as any, res.hash, rc)).name}` : ''}`, verdict: ok ? 'PASS' : 'FAIL', hash: res.hash, gasUsed: rc.gasUsed.toString() });
  out.a8 = { txId: txId.toString(), hash: res.hash, link: txUrl(net, res.hash), status };
  return finish(0);
}

// ── helpers ───────────────────────────────────────────────────────────────────────────────────────
async function configBatch(id: string, kind: 'guard' | 'role', title: string, actions: { actionType: number; data: Hex }[], innerGas: bigint = GAS.innerConfig, outerGas: bigint = GAS.configBatch) {
  const meta = kind === 'guard' ? await signGuardActions(ctx(), actions, localSigner(ownerAcct), innerGas) : await signRoleActions(ctx(), actions, localSigner(ownerAcct), innerGas);
  const hash = await submitBatch(ctx(), kind, meta, vbW, VAULT_BROADCASTER, outerGas);
  const rc = await waitFor(hash);
  const status = rc.status === 'success' ? innerStatus(rc, ACCOUNT) : 'REVERTED';
  const why = status === 'COMPLETED' ? '' : rc.status === 'success' ? '' : `; ${(await decodeMinedRevert(pub as any, hash, rc)).name}`;
  record({ id, title, sender: 'OWNER signs, VAULT_BROADCASTER submits', expected: 'success; record COMPLETED', actual: `${rc.status}; record ${status}${why}`, verdict: status === 'COMPLETED' ? 'PASS' : 'FAIL', hash, gasUsed: rc.gasUsed.toString() });
  return status === 'COMPLETED';
}

async function requestClock(id: string, title: string, to: Address) {
  const res = await new GuardController(pub as any, agentW, ACCOUNT, chain, OWNER).executeWithTimeLock(to, PAY_WEI, NIYAM_PAY_SELECTOR, '0x', GAS.innerCall, NIYAM_PAY_OP_TYPE, opts(AGENT));
  const rc = await waitFor(res.hash);
  let txId: bigint | undefined;
  try { txId = txIdFromReceipt(rc as any, { address: ACCOUNT }); } catch { /* reported below */ }
  if (rc.status !== 'success' || txId === undefined) {
    record({ id, title, sender: 'AGENT', expected: 'success; record PENDING', actual: rc.status === 'success' ? 'no record in the receipt' : `reverted: ${(await decodeMinedRevert(pub as any, res.hash, rc)).name}`, verdict: 'FAIL', hash: res.hash });
    return undefined;
  }
  const rec = await recordOf(pub as any, chain, ACCOUNT, txId, OWNER);
  const block = await pub.getBlock({ blockNumber: rc.blockNumber });
  const ok = rec.status === 1 && rec.releaseTime === block.timestamp + 86_400n;
  record({ id, title, sender: 'AGENT', expected: 'success; record PENDING; releaseTime = block time + 1 day', actual: `txId ${txId}; record ${STATUS[rec.status]}; releaseTime ${rec.releaseTime} (${iso(rec.releaseTime)}); block time ${block.timestamp}`, verdict: ok ? 'PASS' : 'FAIL', hash: res.hash, gasUsed: rc.gasUsed.toString() });
  return ok ? { txId: txId.toString(), to, wei: PAY_WEI.toString(), releaseTime: rec.releaseTime.toString(), releaseTimeIso: iso(rec.releaseTime), hash: res.hash, link: txUrl(net, res.hash) } : undefined;
}

/** Send one attempt for real (explicit gas, no simulation), then classify it; reverts decoded by replay. */
async function attempt(id: string, title: string, sender: string, expect: Expect, send: () => Promise<Hex>) {
  let hash: Hex;
  try { hash = await send(); } catch (e) {
    return { ...record({ id, title, sender, expected: describe(expect), actual: `NOT BROADCAST: ${String((e as Error).message ?? e).split('\n')[0]}`, verdict: 'FAIL' }), bypassed: false };
  }
  const rc = await waitFor(hash);
  const d = rc.status === 'reverted' ? await decodeMinedRevert(pub as any, hash, rc) : undefined;
  const ok = expect === 'success' ? rc.status === 'success' : rc.status === 'reverted' && d?.name === expect.revert && argsMatch(expect.args, d.args);
  const err = d ? `${d.name}(${d.args.map(String).join(', ')})` : undefined;
  const s = record({ id, title, sender, expected: describe(expect), actual: rc.status === 'reverted' ? `reverted: ${err}` : `MINED SUCCESSFULLY (record ${innerStatus(rc, ACCOUNT)})`, verdict: ok ? 'PASS' : 'FAIL', hash, error: err, gasUsed: rc.gasUsed.toString() });
  return { ...s, bypassed: rc.status === 'success' && expect !== 'success' };
}
function describe(e: Expect) { return e === 'success' ? 'success' : `revert ${e.revert}${e.args ? `(${e.args.join(', ')})` : ''}`; }
function argsMatch(want: unknown[] | undefined, got: unknown[]) { return !want || want.every((w, i) => String(w).toLowerCase() === String(got[i]).toLowerCase()); }
function record(s: Step): Step {
  if (s.hash) s.link = txUrl(net, s.hash);
  steps.push(s);
  log(`${s.verdict.padEnd(4)} ${s.id.padEnd(9)} ${s.title}\n          expected: ${s.expected}\n          actual:   ${s.actual}${s.link ? `\n          ${s.link}` : ''}`);
  return s;
}
function waitFor(hash: Hex): Promise<TransactionReceipt> { return pub.waitForTransactionReceipt({ hash, timeout: 180_000 }) as Promise<TransactionReceipt>; }
function iso(t: bigint) { return new Date(Number(t) * 1000).toISOString(); }
function latest(prefix: string) {
  const f = readdirSync('docs/onchain').filter((x) => x.startsWith(prefix) && x.endsWith('.json')).sort().at(-1);
  if (!f) fail(`No docs/onchain/${prefix}*.json.`);
  return f;
}
function key(name: string): PrivateKeyAccount {
  const v = process.env[name];
  if (!v || !/^0x[0-9a-fA-F]{64}$/.test(v)) fail(`${name} missing or malformed in .env.`);
  return privateKeyToAccount(v as Hex);
}
function same(a: string, b: string) { return a.toLowerCase() === b.toLowerCase(); }
function log(s: string) { console.log(s); }
function fail(msg: string): never { console.error(`\nERROR: ${msg}`); process.exit(1); }
function stop(reason: string, _s?: Step) { console.error(`\nSTOPPED: ${reason}`); return finish(2, reason); }
function finish(code: number, stoppedReason?: string) {
  const fails = steps.filter((s) => s.verdict === 'FAIL').length;
  const body = JSON.stringify({
    kind: SUB === 'approve' ? 'agent-approve' : 'agent-proof',
    network: { key: net.key, chainId: net.chainId, explorer: net.explorer },
    startedAt: started.toISOString(), finishedAt: new Date().toISOString(), stoppedReason: stoppedReason ?? null,
    packages: { sdk: '2.0.2', contracts: '2.0.0' },
    roles: { OWNER, VAULT_BROADCASTER, GUARDIAN, AGENT, agentRole: { name: AGENT_ROLE_NAME, hash: AGENT_ROLE, grants: 'EXECUTE_TIME_DELAY_REQUEST on niyamPay and on executeWithTimeLock' } },
    payee: PAYEE, lookalike: LOOKALIKE, payWei: PAY_WEI.toString(), ...out, steps,
  }, (_k, v) => (typeof v === 'bigint' ? v.toString() : v), 2);
  if (RECORD) {
    mkdirSync('docs/onchain', { recursive: true });
    const file = resolve('docs/onchain', `${SUB === 'approve' ? 'agent-approve' : 'agent-proof'}-84532-${started.toISOString().replace(/[:.]/g, '-')}.json`);
    writeFileSync(file, body);
    log(`Evidence: ${file}`);
  }
  log(`\n${steps.length} steps, ${fails} FAIL.`);
  process.exit(code !== 0 ? code : fails ? 1 : 0);
}

main().catch((e) => {
  console.error(String((e as Error)?.stack ?? e).split('\n').slice(0, 4).join('\n'));
  finish(1, `unhandled: ${String((e as Error)?.message ?? e).split('\n')[0]}`);
});
