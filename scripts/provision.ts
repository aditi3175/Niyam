/**
 * Niyam provisioning (ARCHITECTURE §4.4, §7.2): the owner's own wallet mints a Vault and a Spend account
 * (self-owner mint, §3.3), applies each account's guard and role batches from @niyam/encoder, reads every role's
 * permissions back, makes one allowed payment from Spend on the signed path, and starts two clocks on the Vault:
 * a time-locked niyamPay request and a guardian recovery request.
 *
 *   pnpm provision                                     # Base Sepolia rehearsal (history: OWNER)
 *   pnpm provision -- --bootstrap-payees --large-batch # testnet: make a history first; also measure a large batch
 *   pnpm provision -- --network base --confirm-mainnet # Base mainnet, small batches only
 *
 * Keys come from .env (OWNER, GUARDIAN, VAULT_BROADCASTER, SPEND_BROADCASTER *_PRIVATE_KEY). This script prints
 * addresses and hashes only, never a key. Evidence: docs/onchain/provision-<chainId>-<time>.json.
 */
import { createPublicClient, createWalletClient, http, getAddress, formatEther, type Address, type Hex, type TransactionReceipt } from 'viem';
import { privateKeyToAccount, generatePrivateKey, type PrivateKeyAccount } from 'viem/accounts';
import { base, baseSepolia } from 'viem/chains';
import { GuardController, SecureOwnable, txIdFromReceipt, GUARD_CONTROLLER_FUNCTION_SELECTORS as GCS } from '@bloxchain/sdk';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { NETWORKS, rpcUrl, txUrl, addressUrl, VAULT_MIN_TIMELOCK_SEC, type NetworkKey } from '@niyam/config';
import { readHistory } from '@niyam/reader';
import { authorRulebook, type Rulebook } from '@niyam/author';
import { encodeRulebook, reviewBatches, PROFILES, type Encoded } from '@niyam/encoder';
import {
  GAS, SEND, NIYAM_PAY_SELECTOR, NIYAM_PAY_OP_TYPE, signMeta, signPackage, submitPackage, packageToJson, packageFromJson, mintAccount, readRoles, innerStatus,
  recordOf, auditPermissions, decodeMinedRevert, localSigner, type Ctx,
} from '@niyam/chain';

// ── arguments ─────────────────────────────────────────────────────────────────────────────────────
const argv = process.argv.slice(2);
const arg = (k: string) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : undefined);
const networkKey = (arg('--network') ?? 'base-sepolia') as NetworkKey;
const net = NETWORKS[networkKey];
if (!net) fail(`Unknown --network ${networkKey}.`);
const MAINNET = networkKey === 'base';
if (MAINNET && !argv.includes('--confirm-mainnet')) fail('Base mainnet needs --confirm-mainnet.');
const BOOTSTRAP = argv.includes('--bootstrap-payees');
const LARGE = argv.includes('--large-batch');
if (MAINNET && (BOOTSTRAP || LARGE)) fail('--bootstrap-payees and --large-batch are testnet-only: on mainnet only the small batches run.');
const PAY_WEI = BigInt(arg('--pay-wei') ?? '100000000000000'); // 0.0001 ETH
const BOOT_WEI = 10_000_000_000_000n; // 0.00001 ETH per bootstrap payment
const chain = MAINNET ? base : baseSepolia;

// ── keys: addresses only ever leave this block ───────────────────────────────────────────────────
if (existsSync('.env')) process.loadEnvFile('.env');
const ownerAcct = key('OWNER_PRIVATE_KEY');
const guardianAcct = key('GUARDIAN_PRIVATE_KEY');
const vbAcct = key('VAULT_BROADCASTER_PRIVATE_KEY');
const sbAcct = key('SPEND_BROADCASTER_PRIVATE_KEY');
const OWNER = ownerAcct.address, GUARDIAN = guardianAcct.address, VAULT_BROADCASTER = vbAcct.address, SPEND_BROADCASTER = sbAcct.address;
const HISTORY = getAddress(arg('--history') ?? OWNER);

// Separation of keys (§2.3): checked before anything is sent.
{
  const distinct: [string, Address, string, Address][] = [
    ['VAULT_BROADCASTER', VAULT_BROADCASTER, 'OWNER', OWNER],
    ['VAULT_BROADCASTER', VAULT_BROADCASTER, 'SPEND_BROADCASTER', SPEND_BROADCASTER],
    ['SPEND_BROADCASTER', SPEND_BROADCASTER, 'OWNER', OWNER],
    ['GUARDIAN', GUARDIAN, 'OWNER', OWNER],
  ];
  for (const [an, a, bn, b] of distinct) if (same(a, b)) fail(`${an} must be a different key from ${bn} (both are ${a}).`);
}

const transport = http(rpcUrl(net!), { timeout: 30_000, retryCount: 3 });
const pub = createPublicClient({ chain, transport });
const wallet = (a: PrivateKeyAccount) => createWalletClient({ chain, transport, account: a });
const ownerW = wallet(ownerAcct), guardianW = wallet(guardianAcct), vbW = wallet(vbAcct), sbW = wallet(sbAcct);

interface Step { id: string; title: string; verdict: 'PASS' | 'FAIL' | 'INFO'; detail: string; hash?: Hex; link?: string; gasUsed?: string; [k: string]: unknown }
const steps: Step[] = [];
const started = new Date();
const out: Record<string, any> = { vault: {}, spend: {}, clocks: {}, payment: {}, gasCalibration: [] };

async function main() {
  log(`Niyam provisioning — ${net!.name} (${net!.chainId}) — ${started.toISOString()}`);
  log(`OWNER ${OWNER}\nGUARDIAN ${GUARDIAN}\nVAULT_BROADCASTER ${VAULT_BROADCASTER}\nSPEND_BROADCASTER ${SPEND_BROADCASTER}\nhistory source ${HISTORY}`);
  if ((await pub.getChainId()) !== net!.chainId) fail(`RPC is not on chain ${net!.chainId}.`);

  // ── 0. balance check before any send (nominal: one small guard + role batch per account) ─────────
  const nominal = 2_300_000n;
  if (!(await preflight({ vault: [nominal, nominal], spend: [nominal, nominal], large: [] }, false))) return stop('OWNER balance is below what this run needs. Nothing was sent.');

  // ── 1. history → rulebook (testnet: make a history first, if asked) ─────────────────────────────
  if (BOOTSTRAP) {
    if (!same(HISTORY, OWNER)) fail('--bootstrap-payees writes history for OWNER; do not combine it with --history.');
    const payees = [0, 1].map(() => privateKeyToAccount(generatePrivateKey()).address);
    for (const p of payees) for (let i = 0; i < 2; i++) {
      const hash = await ownerW.sendTransaction({ to: p, value: BOOT_WEI, gas: GAS.fund });
      const rc = await waitFor(hash);
      record({ id: `1-boot`, title: `Bootstrap history: OWNER pays ${p} (${i + 1}/2)`, verdict: rc.status === 'success' ? 'INFO' : 'FAIL', detail: `${formatEther(BOOT_WEI)} ETH`, hash, gasUsed: rc.gasUsed.toString() });
    }
    out.bootstrapPayees = payees;
  }
  const rb = await rulebookFor(HISTORY, out.bootstrapPayees as Address[] | undefined);
  if (!rb) return stop('No rulebook: see above.');
  const roleAddrs = [OWNER, GUARDIAN, VAULT_BROADCASTER, SPEND_BROADCASTER, HISTORY];
  const own = rb.payees.filter((p) => p.included && roleAddrs.some((a) => same(a, p.subject)));
  if (own.length) log(`Left out of the payee set (Niyam's own role keys, paid only as gas top-ups): ${own.map((p) => p.subject).join(', ')}`);
  const book: Rulebook = { ...rb, payees: rb.payees.filter((p) => !own.includes(p)) };
  const proposed = book.payees.filter((p) => p.included && p.subjectKind === 'eoa');
  if (!proposed.length) return stop(`The history of ${HISTORY} has no payee paid twice or more, so there is nothing to whitelist. On testnet, run with --bootstrap-payees; on mainnet, pass --history with an address that has repeat payees.`);
  const vaultPayee = proposed[0]!; // the most-paid payee: the Vault's narrow set
  const vaultEnc = encodeRulebook(book, { profile: 'vault', vaultPayees: [vaultPayee.id] });
  const spendEnc = encodeRulebook(book, { profile: 'spend' }); // payees only: no target is ticked
  for (const [name, enc] of [['Vault', vaultEnc], ['Spend', spendEnc]] as const) {
    const r = reviewBatches(enc, book);
    if (!r.offerable) return stop(`${name} batches are not offerable: ${r.refusals.join(' ')}`);
    record({ id: '1-review', title: `${name} batches reviewed`, verdict: 'PASS', detail: `${enc.batches.length} batch(es), ${enc.batches.reduce((s, b) => s + b.actions.length, 0)} actions; payees ${enc.approved.length}; no forbidden grant: ${r.noForbiddenGrant}` });
  }
  const payeeOf = (enc: Encoded) => book.payees.filter((p) => enc.approved.includes(p.id)).map((p) => getAddress(p.subject));
  out.vault.payees = payeeOf(vaultEnc);
  out.spend.payees = payeeOf(spendEnc);

  let largeEnc: Encoded | undefined;
  if (LARGE) {
    const fx = JSON.parse(readFileSync('packages/author/test/fixtures/base-active-trader.json', 'utf8'));
    const trb = authorRulebook(fx.history) as Rulebook;
    largeEnc = encodeRulebook(trb, { profile: 'spend', ticked: [...trb.payees.filter((p) => !p.included), ...trb.targets].map((r) => r.id) });
    if (!reviewBatches(largeEnc, trb).offerable) return stop('Large calibration batch is not offerable.');
  }

  // ── 0'. exact balance check, now that the batches are known; then gas top-ups from OWNER ─────────
  const outer = (e: Encoded) => e.batches.map((b) => BigInt(b.outerGas));
  if (!(await preflight({ vault: outer(vaultEnc), spend: outer(spendEnc), large: largeEnc ? outer(largeEnc) : [] }, true))) return stop('OWNER balance is below what this run needs.');

  // ── 2. mint Vault, then Spend ────────────────────────────────────────────────────────────────────
  const VAULT = await mint('vault', 'Vault', VAULT_BROADCASTER);
  if (!VAULT) return stop('Vault mint failed.');
  const SPEND = await mint('spend', 'Spend', SPEND_BROADCASTER);
  if (!SPEND) return stop('Spend mint failed.');

  // Fund: Spend pays now; the Vault must hold the amount when the owner approves after releaseTime.
  for (const [n, a] of [['Spend', SPEND], ['Vault', VAULT]] as const) {
    const hash = await ownerW.sendTransaction({ to: a, value: PAY_WEI, gas: GAS.deploy });
    const rc = await waitFor(hash);
    record({ id: '2-fund', title: `Fund ${n} with ${formatEther(PAY_WEI)} ETH`, verdict: rc.status === 'success' ? 'PASS' : 'FAIL', detail: rc.status, hash, gasUsed: rc.gasUsed.toString() });
    if (rc.status !== 'success') return stop(`Funding ${n} failed.`);
  }

  // ── 3. batches, then read every role back ────────────────────────────────────────────────────────
  if (!(await applyBatches('vault', 'Vault', VAULT, vaultEnc, vbW, VAULT_BROADCASTER))) return stop('A Vault batch failed.');
  if (!(await applyBatches('spend', 'Spend', SPEND, spendEnc, sbW, SPEND_BROADCASTER))) return stop('A Spend batch failed.');
  for (const [n, a, enc, prof] of [['Vault', VAULT, vaultEnc, 'vault'], ['Spend', SPEND, spendEnc, 'spend']] as const) {
    const audit = await auditPermissions(pub as any, chain, a, OWNER, { whitelist: { [NIYAM_PAY_SELECTOR]: payeeOf(enc) } });
    const want = PROFILES[prof].grants;
    const bitsOk = audit.niyamPayBitmap.OWNER === (want.OWNER ?? null) && audit.niyamPayBitmap.BROADCASTER === (want.BROADCASTER ?? null) && audit.niyamPayBitmap.RECOVERY === null;
    const ok = audit.ok && bitsOk;
    record({ id: '3-audit', title: `${n}: read back every role; no role holds native transfer, transfer, transferFrom or approve`, verdict: ok ? 'PASS' : 'FAIL', detail: audit.notes.join(' | ') });
    out[prof].audit = { ok, notes: audit.notes, niyamPayBitmap: audit.niyamPayBitmap };
    if (!ok) return stop(`${n} permission read-back failed.`);
  }

  // ── 4. one allowed payment from Spend, signed path ──────────────────────────────────────────────
  {
    const payee = out.spend.payees[0] as Address;
    const ctx: Ctx = { pub: pub as any, chain, net: net!, account: SPEND, owner: OWNER };
    const before = await pub.getBalance({ address: payee });
    const meta = await signMeta(ctx, { target: payee, value: PAY_WEI, selector: NIYAM_PAY_SELECTOR, opType: NIYAM_PAY_OP_TYPE, handler: GCS.REQUEST_AND_APPROVE_EXECUTION_SELECTOR }, localSigner(ownerAcct));
    const r = await new GuardController(pub as any, sbW, SPEND, chain, OWNER).requestAndApproveExecution(meta, { from: SPEND_BROADCASTER, gas: GAS.pay, ...SEND });
    const rc = await waitFor(r.hash);
    const delta = (await pub.getBalance({ address: payee, blockNumber: rc.blockNumber })) - before;
    const status = innerStatus(rc, SPEND);
    const ok = rc.status === 'success' && status === 'COMPLETED' && delta === PAY_WEI;
    record({ id: '4-pay', title: `Spend: allowed niyamPay → ${payee}, owner-signed, Spend broadcaster submits`, verdict: ok ? 'PASS' : 'FAIL', detail: `record ${status}; payee +${formatEther(delta)} ETH`, hash: r.hash, gasUsed: rc.gasUsed.toString() });
    out.payment = { from: SPEND, to: payee, wei: PAY_WEI.toString(), hash: r.hash, link: txUrl(net!, r.hash), status };
    if (!ok) return stop('The allowed payment did not complete.');
  }

  // ── 5. start the clocks on the Vault ─────────────────────────────────────────────────────────────
  {
    const payee = out.vault.payees[0] as Address;
    const r = await new GuardController(pub as any, ownerW, VAULT, chain, OWNER).executeWithTimeLock(payee, PAY_WEI, NIYAM_PAY_SELECTOR, '0x', GAS.innerCall, NIYAM_PAY_OP_TYPE, { from: OWNER, gas: GAS.request, ...SEND });
    const clock = await clockOf(r.hash, VAULT, `Vault: time-locked niyamPay request → ${payee} (owner)`);
    if (!clock) return stop('The Vault payment request did not start a clock.');
    out.clocks.vaultPayment = { ...clock, to: payee, wei: PAY_WEI.toString(), approveBy: 'OWNER (approveTimeLockExecution) after releaseTime', cancelBy: 'OWNER (cancelTimeLockExecution)' };
  }
  {
    const r = await new SecureOwnable(pub as any, guardianW, VAULT, chain, OWNER).transferOwnershipRequest({ from: GUARDIAN, gas: GAS.request, ...SEND });
    const clock = await clockOf(r.hash, VAULT, 'Vault: guardian recovery request (transferOwnershipRequest)');
    if (!clock) return stop('The guardian recovery request did not start a clock.');
    out.clocks.guardianRecovery = { ...clock, newOwnerOnApproval: GUARDIAN, approveBy: 'OWNER or GUARDIAN (transferOwnershipDelayedApproval) after releaseTime', cancelBy: 'GUARDIAN (transferOwnershipCancellation)' };
  }

  // ── 6. testnet: a realistically large Spend batch, actual gas against the estimate ──────────────
  if (largeEnc) {
    const CAL = await mint('calibration', 'Gas calibration (Spend profile)', SPEND_BROADCASTER);
    if (CAL) await applyBatches('calibration', 'Calibration', CAL, largeEnc, sbW, SPEND_BROADCASTER, true);
  }
  return finish(0);
}

// ── steps ─────────────────────────────────────────────────────────────────────────────────────────
async function rulebookFor(subject: Address, expect?: Address[]): Promise<Rulebook | undefined> {
  const apiKey = process.env.ALCHEMY_API_KEY;
  if (!apiKey) { log('ALCHEMY_API_KEY is not set: no history source.'); return undefined; }
  for (let i = 0; i < 12; i++) {
    const h = await readHistory(subject, networkKey, { apiKey });
    const seen = (a: Address) => h.transfers.filter((t) => t.direction === 'out' && same(t.to, a)).length >= 2;
    if (!expect || expect.every(seen)) {
      const rb = authorRulebook(h, { now: Math.floor(Date.now() / 1000) }) as Rulebook;
      record({ id: '1-history', title: `Read ${subject}'s history and authored the rulebook`, verdict: rb.blocked.length ? 'FAIL' : 'INFO', detail: `${h.transfers.length} transfers; ${rb.payees.filter((p) => p.included).length} proposed payee(s); ${rb.hazards.length} look-alike pair(s)${rb.blocked.length ? `; BLOCKED: ${rb.blocked.join(' ')}` : ''}` });
      return rb.blocked.length ? undefined : rb;
    }
    log(`  waiting for the indexer to see the bootstrap payments (${i + 1}/12)…`);
    await new Promise((r) => setTimeout(r, 10_000));
  }
  log('The indexer never showed the bootstrap payments.');
  return undefined;
}

async function mint(key: string, name: string, broadcaster: Address): Promise<Address | undefined> {
  const m = await mintAccount(pub as any, ownerW, net!, chain, { owner: OWNER, broadcaster, recovery: GUARDIAN, timeLockPeriodSec: BigInt(VAULT_MIN_TIMELOCK_SEC) });
  if (m.receipt.status !== 'success' || !m.account) {
    record({ id: '2-mint', title: `Mint ${name}`, verdict: 'FAIL', detail: m.receipt.status, hash: m.hash });
    return undefined;
  }
  const a = getAddress(m.account);
  const r = await readRoles(pub as any, chain, a, OWNER);
  const ok = same(r.owner, OWNER) && r.broadcasters.length === 1 && same(r.broadcasters[0]!, broadcaster) && same(r.recovery, GUARDIAN) && r.timeLockPeriodSec === BigInt(VAULT_MIN_TIMELOCK_SEC);
  record({ id: '2-mint', title: `Mint ${name}: cloneBlox(owner=self, broadcaster=${broadcaster}, recovery=GUARDIAN, timelock=${VAULT_MIN_TIMELOCK_SEC})`, verdict: ok ? 'PASS' : 'FAIL', detail: `account ${a}; owner ${r.owner}; broadcaster ${r.broadcasters.join(',')}; recovery ${r.recovery}; timelock ${r.timeLockPeriodSec}`, hash: m.hash, gasUsed: m.receipt.gasUsed.toString() });
  out[key] = { ...(out[key] ?? {}), address: a, link: addressUrl(net!, a), mintHash: m.hash, mintLink: txUrl(net!, m.hash), broadcaster };
  return ok ? a : undefined;
}

/**
 * The web flow's path, exactly: the owner signs every batch of the account in one sitting (sequential nonces), the
 * package goes through JSON as it would to a second device, and the account's broadcaster submits it in order.
 */
async function applyBatches(key: string, name: string, account: Address, enc: Encoded, bw: ReturnType<typeof wallet>, from: Address, calibrate = false) {
  const ctx: Ctx = { pub: pub as any, chain, net: net!, account, owner: OWNER };
  out[key].batches = [];
  const pkg = packageFromJson(packageToJson(await signPackage(ctx, enc, localSigner(ownerAcct), from)));
  return submitPackage(ctx, pkg, bw, from, async ({ kind, part, parts, actions, hash, receipt: rc, status }) => {
    const b = enc.batches.find((x) => x.kind === kind && x.part === part)!;
    const ok = status === 'COMPLETED';
    const why = ok ? '' : `; ${rc.status === 'success' ? 'inner record ' + status : 'reverted: ' + (await decodeMinedRevert(pub as any, hash, rc)).name}`;
    const row = { kind, part, parts, actions, estimate: b.estimate, innerGas: b.innerGas, outerGasLimit: b.outerGas, gasUsed: rc.gasUsed.toString(), status, hash, link: txUrl(net!, hash) };
    out[key].batches.push(row);
    if (calibrate) out.gasCalibration.push({ account, ...row });
    record({ id: '3-batch', title: `${name}: ${kind} batch ${part}/${parts} (${actions} actions), owner-signed in one package, broadcaster ${from} submits`, verdict: ok ? 'PASS' : 'FAIL', detail: `record ${status}; gas used ${rc.gasUsed} of limit ${b.outerGas} (Niyam's inner estimate ${b.estimate}, inner gas ${b.innerGas})${why}`, hash, gasUsed: rc.gasUsed.toString() });
  });
}

async function clockOf(hash: Hex, account: Address, title: string) {
  const rc = await waitFor(hash);
  let txId: bigint | undefined;
  try { txId = txIdFromReceipt(rc as any, { address: account }); } catch { /* reported below */ }
  if (rc.status !== 'success' || txId === undefined) {
    const why = rc.status === 'success' ? 'no record in the receipt' : (await decodeMinedRevert(pub as any, hash, rc)).name;
    record({ id: '5-clock', title, verdict: 'FAIL', detail: why, hash });
    return undefined;
  }
  const rec = await recordOf(pub as any, chain, account, txId, OWNER);
  const ok = rec.status === 1 && rec.releaseTime > 0n; // 1 = PENDING
  const releaseTime = new Date(Number(rec.releaseTime) * 1000).toISOString();
  record({ id: '5-clock', title, verdict: ok ? 'PASS' : 'FAIL', detail: `txId ${txId}; status ${rec.status}; releaseTime ${rec.releaseTime} (${releaseTime})`, hash, gasUsed: rc.gasUsed.toString() });
  return ok ? { txId: txId.toString(), releaseTime: rec.releaseTime.toString(), releaseTimeIso: releaseTime, hash, link: txUrl(net!, hash) } : undefined;
}

/**
 * Nodes require balance ≥ gas × maxFeePerGas for every send: budget each wallet at 3× the current gas price over
 * every explicit gas limit it will use, plus 20% for the L1 data fee. OWNER tops up the two broadcasters and the
 * guardian, so only OWNER needs ETH. With `send` false, checks and reports only.
 */
async function preflight(g: { vault: bigint[]; spend: bigint[]; large: bigint[] }, send: boolean): Promise<boolean> {
  const sum = (xs: bigint[]) => xs.reduce((s, x) => s + x, 0n);
  const gasPrice = await pub.getGasPrice();
  const fee = (gas: bigint) => (gas * gasPrice * 3n * 12n) / 10n;
  const [o, v, s, gd] = await Promise.all([OWNER, VAULT_BROADCASTER, SPEND_BROADCASTER, GUARDIAN].map((address) => pub.getBalance({ address })));
  const vNeeds = fee(sum(g.vault)), sNeeds = fee(sum(g.spend) + GAS.pay + sum(g.large)), gNeeds = fee(GAS.request);
  const top = (have: bigint, need: bigint) => (have < need ? need - have : 0n);
  const tops: [string, Address, bigint][] = [['VAULT_BROADCASTER', VAULT_BROADCASTER, top(v!, vNeeds)], ['SPEND_BROADCASTER', SPEND_BROADCASTER, top(s!, sNeeds)], ['GUARDIAN', GUARDIAN, top(gd!, gNeeds)]];
  const mints = BigInt(g.large.length ? 3 : 2);
  const ownerNeeds = 2n * PAY_WEI + sum(tops.map((t) => t[2])) + fee(mints * GAS.mint + 2n * GAS.deploy + 3n * GAS.fund + GAS.request) + (BOOTSTRAP && !send ? 4n * BOOT_WEI + fee(4n * GAS.fund) : 0n);
  log(`Gas price ${gasPrice} wei. OWNER ${formatEther(o!)} ETH (needs ~${formatEther(ownerNeeds)} incl. top-ups); VAULT_BROADCASTER ${formatEther(v!)} (needs ~${formatEther(vNeeds)}); SPEND_BROADCASTER ${formatEther(s!)} (needs ~${formatEther(sNeeds)}); GUARDIAN ${formatEther(gd!)} (needs ~${formatEther(gNeeds)})`);
  out.preflight = { ...(out.preflight ?? {}), [send ? 'exact' : 'nominal']: { gasPriceWei: gasPrice.toString(), ownerWei: o!.toString(), ownerNeedsWei: ownerNeeds.toString() } };
  if (o! < ownerNeeds) {
    record({ id: '0-balance', title: 'OWNER balance check', verdict: 'FAIL', detail: `OWNER ${OWNER} has ${formatEther(o!)} ETH; this run needs ~${formatEther(ownerNeeds)} ETH on ${net!.name}.` });
    return false;
  }
  record({ id: '0-balance', title: `OWNER balance check (${send ? 'exact' : 'nominal'})`, verdict: 'PASS', detail: `has ${formatEther(o!)}, needs ~${formatEther(ownerNeeds)}` });
  if (!send) return true;
  for (const [who, to, amt] of tops) {
    if (amt === 0n) continue;
    const hash = await ownerW.sendTransaction({ to, value: amt, gas: GAS.fund });
    const rc = await waitFor(hash);
    record({ id: '0-topup', title: `Top up ${who} with gas money from OWNER (${formatEther(amt)} ETH)`, verdict: rc.status === 'success' ? 'PASS' : 'FAIL', detail: rc.status, hash, gasUsed: rc.gasUsed.toString() });
    if (rc.status !== 'success') return false;
  }
  return true;
}

// ── plumbing ──────────────────────────────────────────────────────────────────────────────────────
function record(s: Step): Step {
  if (s.hash) s.link = txUrl(net!, s.hash);
  steps.push(s);
  log(`${s.verdict.padEnd(4)} ${s.id.padEnd(9)} ${s.title}\n          ${s.detail}${s.link ? `\n          ${s.link}` : ''}`);
  return s;
}
function waitFor(hash: Hex): Promise<TransactionReceipt> { return pub.waitForTransactionReceipt({ hash, timeout: 180_000 }) as Promise<TransactionReceipt>; }
function key(name: string): PrivateKeyAccount {
  const v = process.env[name];
  if (!v || !/^0x[0-9a-fA-F]{64}$/.test(v)) fail(`${name} missing or malformed in .env (see .env.example).`);
  return privateKeyToAccount(v as Hex);
}
function same(a: string, b: string) { return a.toLowerCase() === b.toLowerCase(); }
function log(s: string) { console.log(s); }
function fail(msg: string): never { console.error(`\nERROR: ${msg}`); process.exit(1); }
function stop(reason: string) { console.error(`\nSTOPPED: ${reason}`); return finish(2, reason); }
function finish(code: number, stoppedReason?: string) {
  const dir = resolve('docs/onchain');
  mkdirSync(dir, { recursive: true });
  const file = resolve(dir, `provision-${net!.chainId}-${started.toISOString().replace(/[:.]/g, '-')}.json`);
  writeFileSync(file, JSON.stringify({
    network: { key: net!.key, chainId: net!.chainId, explorer: net!.explorer },
    startedAt: started.toISOString(), finishedAt: new Date().toISOString(), stoppedReason: stoppedReason ?? null,
    packages: { sdk: '2.0.2', contracts: '2.0.0' },
    roles: { OWNER, GUARDIAN, VAULT_BROADCASTER, SPEND_BROADCASTER }, historySource: HISTORY, payWei: PAY_WEI.toString(),
    ...out, steps,
  }, (_k, v) => (typeof v === 'bigint' ? v.toString() : v), 2));
  const fails = steps.filter((s) => s.verdict === 'FAIL').length;
  log(`\n${steps.length} steps, ${fails} FAIL. Evidence: ${file}`);
  process.exit(code !== 0 ? code : fails ? 1 : 0);
}

main().catch((e) => {
  console.error(String((e as Error)?.stack ?? e).split('\n').slice(0, 4).join('\n'));
  finish(1, `unhandled: ${String((e as Error)?.message ?? e).split('\n')[0]}`);
});
