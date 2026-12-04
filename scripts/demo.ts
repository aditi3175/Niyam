/**
 * Camera beats for the Niyam demo, on the accounts provisioned on Base Sepolia (scripts/provision.ts evidence).
 *
 *   pnpm demo preflight   GO / NO-GO: RPC, keys' balances, both accounts, their rules, the clocks
 *   pnpm demo fund        OWNER tops up every role key and both accounts to the recording targets (FUND_TARGETS)
 *   pnpm demo beat1       allowed: Spend → listed payee, owner-signed, Spend broadcaster submits
 *   pnpm demo beat2       rejected: Spend → one-character look-alike, valid owner signature → TargetNotWhitelisted
 *   pnpm demo beat3a      rejected: the guardian tries to spend from the Vault → NoPermission
 *   pnpm demo cancel      cancelled: OWNER requests a NEW time-locked Vault payment, then cancels it (clocks 1 and 2 untouched)
 *   pnpm demo clocks      both pending Vault requests, releaseTime in UTC and IST, live countdown (--watch: until release)
 *   pnpm demo beat3b      (--record: evidence for /proof) OWNER approves clock 1 (the time-locked Vault payment) → COMPLETED
 *   pnpm demo beat3c      GUARDIAN approves clock 2 (recovery) → the guardian owns the Vault. Needs --yes
 *
 * Reads keys from .env and prints addresses (truncated) and hashes only, never a key.
 */
import { createPublicClient, createWalletClient, http, getAddress, formatEther, parseEther, recoverTypedDataAddress, type Address, type Hex, type TransactionReceipt } from 'viem';
import { privateKeyToAccount, type PrivateKeyAccount } from 'viem/accounts';
import { baseSepolia } from 'viem/chains';
import { GuardController, SecureOwnable, txIdFromReceipt, buildMetaTxTypedData, TX_STATUS_NAMES, GUARD_CONTROLLER_FUNCTION_SELECTORS as GCS } from '@bloxchain/sdk';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { NETWORKS, rpcUrl, txUrl } from '@niyam/config';
import {
  GAS, SEND, NIYAM_PAY_SELECTOR, NIYAM_PAY_OP_TYPE, signMeta, localSigner, innerStatus, recordOf, readRoles, auditPermissions,
  decodeMinedRevert, type Ctx,
} from '@niyam/chain';

// ── presentation ──────────────────────────────────────────────────────────────────────────────────
const C = { b: '\x1b[1m', dim: '\x1b[2m', red: '\x1b[31m', green: '\x1b[32m', yellow: '\x1b[33m', cyan: '\x1b[36m', inv: '\x1b[7m', x: '\x1b[0m' };
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const W = 78;
const banner = (title: string, color = C.cyan) => console.log(`\n${color}${C.b}${'━'.repeat(W)}\n  ${title}\n${'━'.repeat(W)}${C.x}\n`);
const row = (k: string, v: string) => console.log(`  ${C.dim}${k.padEnd(18)}${C.x} ${v}`);
const big = (s: string, color: string) => console.log(`\n  ${color}${C.b}${C.inv} ${s} ${C.x}\n`);
const link = (hash: Hex) => row('Basescan', `${C.cyan}${txUrl(net, hash)}${C.x}`);
const utc = (t: bigint) => new Date(Number(t) * 1000).toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
const ist = (t: bigint) => new Date(Number(t) * 1000 + 5.5 * 3600_000).toISOString().replace('T', ' ').slice(0, 19) + ' IST';
const dur = (s: number) => { const a = Math.max(0, Math.floor(s)); return `${Math.floor(a / 3600)}h ${String(Math.floor(a / 60) % 60).padStart(2, '0')}m ${String(a % 60).padStart(2, '0')}s`; };

// ── setup ─────────────────────────────────────────────────────────────────────────────────────────
const [cmd = 'help', ...rest] = process.argv.slice(2);
const flag = (k: string) => rest.includes(k);
const net = NETWORKS['base-sepolia'];
const chain = baseSepolia;
const BEAT_WEI = 100_000_000_000_000n; // 0.0001 ETH
const ETH = (s: string) => parseEther(s);
/** Recording targets. `pnpm demo fund` sends only the difference; `pnpm demo preflight` checks the same numbers. */
const KEY_TARGET = ETH('0.0005');          // each role key: gas for many retakes
const SPEND_TARGET = ETH('0.001');         // ~10 retakes of beat 1 at 0.0001 each
const VAULT_SPARE = ETH('0.0002');         // on top of clock 1's pending payment
if (existsSync('.env')) process.loadEnvFile('.env');
const key = (n: string): PrivateKeyAccount => {
  const v = process.env[n];
  if (!v || !/^0x[0-9a-fA-F]{64}$/.test(v)) die(`${n} missing or malformed in .env.`);
  return privateKeyToAccount(v as Hex);
};
const ownerA = key('OWNER_PRIVATE_KEY'), guardianA = key('GUARDIAN_PRIVATE_KEY'), sbA = key('SPEND_BROADCASTER_PRIVATE_KEY'), vbA = key('VAULT_BROADCASTER_PRIVATE_KEY');
const OWNER = ownerA.address, GUARDIAN = guardianA.address, SB = sbA.address, VB = vbA.address;

/** The newest Base Sepolia provisioning run that started both clocks. Override with --evidence <file>. */
const evFile = rest.includes('--evidence') ? rest[rest.indexOf('--evidence') + 1]! : readdirSync('docs/onchain').filter((f) => f.startsWith('provision-84532-')).sort().reverse()
  .map((f) => `docs/onchain/${f}`).find((f) => { const j = JSON.parse(readFileSync(f, 'utf8')); return j.clocks?.vaultPayment && j.clocks?.guardianRecovery; });
if (!evFile) die('No Base Sepolia provisioning evidence with both clocks in docs/onchain.');
const ev = JSON.parse(readFileSync(evFile!, 'utf8'));
const VAULT = getAddress(ev.vault.address), SPEND = getAddress(ev.spend.address);
const PAYEE = getAddress(ev.payment.to as string);
const LOOKALIKE = lookalikeOf(PAYEE);
const CLOCK1 = BigInt(ev.clocks.vaultPayment.txId), CLOCK2 = BigInt(ev.clocks.guardianRecovery.txId);

const transport = http(rpcUrl(net), { timeout: 30_000, retryCount: 3 });
const pub = createPublicClient({ chain, transport });
const w = (a: PrivateKeyAccount) => createWalletClient({ chain, transport, account: a });
const spendCtx: Ctx = { pub: pub as any, chain, net, account: SPEND, owner: OWNER };
const waitFor = (hash: Hex) => pub.waitForTransactionReceipt({ hash, timeout: 180_000 }) as Promise<TransactionReceipt>;

async function vaultOwner(): Promise<Address> { return (await readRoles(pub as any, chain, VAULT, OWNER).catch(() => readRoles(pub as any, chain, VAULT, GUARDIAN))).owner; }
async function clock(txId: bigint) {
  const readAs = (await vaultOwner()).toLowerCase() === OWNER.toLowerCase() ? OWNER : GUARDIAN;
  const r = await recordOf(pub as any, chain, VAULT, txId, readAs);
  return { ...r, statusName: TX_STATUS_NAMES[r.status as keyof typeof TX_STATUS_NAMES] ?? String(r.status) };
}
async function chainNow() { return Number((await pub.getBlock()).timestamp); }

// ── beats ─────────────────────────────────────────────────────────────────────────────────────────
async function beat1() {
  banner('BEAT 1 · ALLOWED — Spend pays a payee from your own history', C.green);
  row('From (Spend)', short(SPEND));
  row('To (payee)', `${short(PAYEE)}  ${C.dim}on the whitelist: paid twice in the owner's history${C.x}`);
  row('Amount', `${formatEther(BEAT_WEI)} ETH`);
  row('Signed by', `OWNER ${short(OWNER)} · submitted by Spend broadcaster ${short(SB)}`);
  const before = await pub.getBalance({ address: PAYEE });
  const meta = await signMeta(spendCtx, { target: PAYEE, value: BEAT_WEI, selector: NIYAM_PAY_SELECTOR, opType: NIYAM_PAY_OP_TYPE, handler: GCS.REQUEST_AND_APPROVE_EXECUTION_SELECTOR }, localSigner(ownerA));
  console.log(`\n  ${C.dim}submitting…${C.x}`);
  const r = await new GuardController(pub as any, w(sbA), SPEND, chain, OWNER).requestAndApproveExecution(meta, { from: SB, gas: GAS.pay, ...SEND });
  const rc = await waitFor(r.hash);
  const status = innerStatus(rc, SPEND);
  const delta = (await pub.getBalance({ address: PAYEE, blockNumber: rc.blockNumber })) - before;
  if (rc.status === 'success' && status === 'COMPLETED') big(`ALLOWED · record ${status} · payee +${formatEther(delta)} ETH`, C.green);
  else big(`UNEXPECTED · tx ${rc.status} · record ${status}`, C.red);
  link(r.hash);
}

async function beat2() {
  banner('BEAT 2 · THE ATTACK — same owner, valid signature, one character off', C.red);
  row('Real payee', highlight(PAYEE, LOOKALIKE));
  row('Look-alike', highlight(LOOKALIKE, PAYEE));
  row('Amount', `${formatEther(BEAT_WEI)} ETH`);
  const meta = await signMeta(spendCtx, { target: LOOKALIKE, value: BEAT_WEI, selector: NIYAM_PAY_SELECTOR, opType: NIYAM_PAY_OP_TYPE, handler: GCS.REQUEST_AND_APPROVE_EXECUTION_SELECTOR }, localSigner(ownerA));
  const version = await new GuardController(pub as any, undefined, SPEND, chain, OWNER).protocolVersion();
  const signer = await recoverTypedDataAddress({ ...(buildMetaTxTypedData(meta, SPEND, net.chainId, version) as any), signature: meta.signature as Hex });
  const valid = signer.toLowerCase() === OWNER.toLowerCase();
  row('Signature', valid ? `${C.green}${C.b}VALID${C.x} — recovers to the legitimate OWNER ${short(signer)}` : `${C.red}recovers to ${short(signer)}${C.x}`);
  console.log(`\n  ${C.dim}submitting… (no simulation: the account itself must refuse it, on-chain)${C.x}`);
  const r = await new GuardController(pub as any, w(sbA), SPEND, chain, OWNER).requestAndApproveExecution(meta, { from: SB, gas: GAS.attempt, ...SEND });
  const rc = await waitFor(r.hash);
  if (rc.status === 'success') { big(`NOT REFUSED · record ${innerStatus(rc, SPEND)}`, C.red); link(r.hash); return; }
  const d = await decodeMinedRevert(pub as any, r.hash, rc);
  big(`REVERTED ON-CHAIN · ${d.name}(${d.args.map(fmtArg).join(', ')})`, C.red);
  row('Meaning', `the account refused: ${short(LOOKALIKE)} is not on the niyamPay whitelist`);
  row('Money moved', '0 — no record was created');
  link(r.hash);
}

async function beat3a() {
  banner('BEAT 3a · THE GUARDIAN TRIES TO SPEND FROM THE VAULT', C.yellow);
  row('Guardian', `${short(GUARDIAN)}  ${C.dim}RECOVERY_ROLE on the Vault${C.x}`);
  row('Vault', short(VAULT));
  row('Attempt', `niyamPay → ${short(PAYEE)} (a listed payee), ${formatEther(BEAT_WEI)} ETH`);
  console.log(`\n  ${C.dim}submitting… (no simulation)${C.x}`);
  const r = await new GuardController(pub as any, w(guardianA), VAULT, chain, OWNER).executeWithTimeLock(PAYEE, BEAT_WEI, NIYAM_PAY_SELECTOR, '0x', GAS.innerCall, NIYAM_PAY_OP_TYPE, { from: GUARDIAN, gas: GAS.attempt, ...SEND });
  const rc = await waitFor(r.hash);
  if (rc.status === 'success') { big('NOT REFUSED', C.red); link(r.hash); return; }
  const d = await decodeMinedRevert(pub as any, r.hash, rc);
  big(`REVERTED ON-CHAIN · ${d.name}(${d.args.map(fmtArg).join(', ')})`, C.yellow);
  row('Meaning', 'the guardian can recover the account, never spend from it');
  link(r.hash);
}

async function cancel() {
  banner('REVIEW-BEFORE-SETTLE · CANCELLED — the owner stops a time-locked Vault payment', C.yellow);
  const vaultOwnerNow = await vaultOwner();
  if (vaultOwnerNow.toLowerCase() !== OWNER.toLowerCase()) die(`The Vault's owner is ${short(vaultOwnerNow)}, not OWNER: run this before beat3c.`);
  const before1 = await clock(CLOCK1), before2 = await clock(CLOCK2);
  row('Untouched', `clock 1 (txId ${CLOCK1}) ${before1.statusName} · clock 2 (txId ${CLOCK2}) ${before2.statusName}`);
  row('Vault', short(VAULT));
  row('Request', `niyamPay → ${short(PAYEE)} (the listed payee), ${formatEther(BEAT_WEI)} ETH, one-day time lock`);
  const gc = new GuardController(pub as any, w(ownerA), VAULT, chain, OWNER);

  console.log(`\n  ${C.dim}OWNER ${short(OWNER)} requests…${C.x}`);
  const req = await gc.executeWithTimeLock(PAYEE, BEAT_WEI, NIYAM_PAY_SELECTOR, '0x', GAS.innerCall, NIYAM_PAY_OP_TYPE, { from: OWNER, gas: GAS.request, ...SEND });
  const rcReq = await waitFor(req.hash);
  if (rcReq.status !== 'success') { big(`REQUEST FAILED · tx ${rcReq.status}`, C.red); link(req.hash); process.exitCode = 1; return; }
  const txId = txIdFromReceipt(rcReq as any, { address: VAULT }) as bigint;
  if (txId === CLOCK1 || txId === CLOCK2) die(`New request got txId ${txId}, which is a clock: refusing to cancel it.`);
  const pending = await clock(txId);
  row('New request', `txId ${txId} · ${pending.statusName === 'PENDING' ? `${C.yellow}${C.b}PENDING${C.x}` : pending.statusName} · releaseTime ${ist(pending.releaseTime)} (${utc(pending.releaseTime)})`);
  link(req.hash);

  console.log(`\n  ${C.dim}…and cancels it straight away, long before release.${C.x}`);
  const can = await gc.cancelTimeLockExecution(txId, { from: OWNER, gas: GAS.pay, ...SEND });
  const rcCan = await waitFor(can.hash);
  const after = await clock(txId);
  const after1 = await clock(CLOCK1), after2 = await clock(CLOCK2);
  const vaultBal = await pub.getBalance({ address: VAULT });
  const ok = rcCan.status === 'success' && after.statusName === 'CANCELLED';
  big(ok ? `CANCELLED · txId ${txId} · nothing moved` : `UNEXPECTED · tx ${rcCan.status} · record ${after.statusName}`, ok ? C.green : C.red);
  link(can.hash);
  const same = after1.statusName === before1.statusName && after1.releaseTime === before1.releaseTime && after2.statusName === before2.statusName && after2.releaseTime === before2.releaseTime;
  row('Clocks', same ? `${C.green}unchanged${C.x}: clock 1 ${after1.statusName}, clock 2 ${after2.statusName}` : `${C.red}${C.b}CHANGED${C.x}: clock 1 ${before1.statusName}→${after1.statusName}, clock 2 ${before2.statusName}→${after2.statusName}`);
  row('Vault balance', `${formatEther(vaultBal)} ETH`);
  if (!ok || !same) { process.exitCode = 1; return; }
  if (flag('--record')) {
    mkdirSync('docs/onchain', { recursive: true });
    const file = `docs/onchain/cancel-84532-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
    writeFileSync(file, JSON.stringify({
      network: 'base-sepolia', chainId: net.chainId, vault: VAULT, by: 'OWNER', payee: PAYEE, valueWei: BEAT_WEI.toString(), txId: txId.toString(),
      request: { hash: req.hash, link: txUrl(net, req.hash), status: pending.statusName, releaseTime: pending.releaseTime.toString() },
      cancel: { hash: can.hash, link: txUrl(net, can.hash), status: after.statusName },
      clocksUnchanged: { [String(CLOCK1)]: after1.statusName, [String(CLOCK2)]: after2.statusName },
    }, null, 1) + '\n');
    row('Evidence', file);
  }
}

async function clocks() {
  banner('THE CLOCKS · two requests waiting on the Vault (one-day time lock)', C.cyan);
  const c1 = await clock(CLOCK1), c2 = await clock(CLOCK2);
  const now = await chainNow();
  for (const [name, c, what] of [['Clock 1', c1, `Vault payment ${formatEther(c1.value)} ETH → ${short(c1.target)}`], ['Clock 2', c2, `Guardian recovery: ownership → ${short(GUARDIAN)}`]] as const) {
    console.log(`  ${C.b}${name}${C.x} · txId ${c.txId} · ${what}`);
    row('status', c.statusName === 'PENDING' ? `${C.yellow}${C.b}PENDING${C.x}` : `${C.green}${C.b}${c.statusName}${C.x}`);
    row('releaseTime', `${utc(c.releaseTime)}  ·  ${C.b}${ist(c.releaseTime)}${C.x}`);
    row('requested in', `${C.cyan}${name === 'Clock 1' ? ev.clocks.vaultPayment.link : ev.clocks.guardianRecovery.link}${C.x}`);
    console.log();
  }
  const release = Number(c1.releaseTime > c2.releaseTime ? c1.releaseTime : c2.releaseTime);
  const offset = now - Date.now() / 1000; // chain clock vs local clock
  const watch = flag('--watch');
  const until = Date.now() + (watch ? Infinity : 10_000);
  while (Date.now() < until) {
    const left = release - (Date.now() / 1000 + offset);
    process.stdout.write(`\r  ${C.b}${left > 0 ? `${C.yellow}releases in ${dur(left)}` : `${C.green}RELEASED — beat3b and beat3c may run`}${C.x}   `);
    if (left <= 0) break;
    await new Promise((r) => setTimeout(r, 1000));
  }
  console.log('\n');
  if (release > now) console.log(`  ${C.dim}beat3b / beat3c refuse to run before release (chain time is the judge, not this laptop).${C.x}\n`);
}

async function beat3b() {
  banner('BEAT 3b · REVIEW-BEFORE-SETTLE — the owner approves the time-locked Vault payment', C.green);
  const c = await clock(CLOCK1);
  const now = await chainNow();
  row('Clock 1', `txId ${c.txId} · ${c.statusName} · release ${ist(c.releaseTime)}`);
  if (c.statusName !== 'PENDING') die(`Clock 1 is ${c.statusName}, not PENDING.`);
  if (BigInt(now) < c.releaseTime) die(`Too early: releases in ${dur(Number(c.releaseTime) - now)} (chain time). Run \`pnpm demo clocks --watch\`.`);
  const before = await pub.getBalance({ address: c.target });
  console.log(`\n  ${C.dim}OWNER ${short(OWNER)} approves after releaseTime…${C.x}`);
  const r = await new GuardController(pub as any, w(ownerA), VAULT, chain, OWNER).approveTimeLockExecution(CLOCK1, { from: OWNER, gas: GAS.pay, ...SEND });
  const rc = await waitFor(r.hash);
  const after = await clock(CLOCK1);
  const delta = (await pub.getBalance({ address: c.target, blockNumber: rc.blockNumber })) - before;
  if (rc.status === 'success' && after.statusName === 'COMPLETED') big(`COMPLETED · waited one day · payee +${formatEther(delta)} ETH`, C.green);
  else big(`UNEXPECTED · tx ${rc.status} · record ${after.statusName}`, C.red);
  link(r.hash);
  recordClock(1, CLOCK1, r.hash, String(after.statusName), 'OWNER');
}

async function beat3c() {
  banner('BEAT 3c · RECOVERY — the guardian takes over the Vault after the time lock', C.yellow);
  const c1 = await clock(CLOCK1), c2 = await clock(CLOCK2);
  const now = await chainNow();
  row('Clock 1', `${c1.statusName}`);
  row('Clock 2', `txId ${c2.txId} · ${c2.statusName} · release ${ist(c2.releaseTime)}`);
  if (c2.statusName !== 'PENDING') die(`Clock 2 is ${c2.statusName}, not PENDING.`);
  if (BigInt(now) < c2.releaseTime) die(`Too early: releases in ${dur(Number(c2.releaseTime) - now)} (chain time).`);
  if (c1.statusName !== 'COMPLETED' && !flag('--force')) die('Clock 1 is not COMPLETED. Run beat3b first: after recovery the OWNER can no longer approve it. (--force to override.)');
  console.log(`\n  ${C.yellow}${C.b}After this, the Vault's owner is the GUARDIAN ${short(GUARDIAN)}. What stops working for OWNER ${short(OWNER)} on the Vault:${C.x}`);
  for (const s of [
    'requesting, approving and cancelling time-locked Vault payments (OWNER held those on niyamPay)',
    'signing Vault config batches (new payees, role changes) — the new owner signs them',
    'cancelling a guardian action — the old owner key has no role left on the Vault',
    'pnpm demo beat3b, and any further Vault beat as OWNER',
  ]) console.log(`    · ${s}`);
  console.log(`  ${C.dim}Not affected: the Spend account (its owner stays ${short(OWNER)}); the Vault's broadcaster and whitelist.${C.x}\n`);
  if (!flag('--yes')) die('Re-run with --yes to approve the recovery.');
  const r = await new SecureOwnable(pub as any, w(guardianA), VAULT, chain, OWNER).transferOwnershipDelayedApproval(CLOCK2, { from: GUARDIAN, gas: GAS.pay, ...SEND });
  const rc = await waitFor(r.hash);
  const newOwner = await vaultOwner();
  const ok = rc.status === 'success' && newOwner.toLowerCase() === GUARDIAN.toLowerCase();
  if (ok) big(`RECOVERED · Vault owner is now the guardian ${short(newOwner)}`, C.green);
  else big(`UNEXPECTED · tx ${rc.status} · owner ${short(newOwner)}`, C.red);
  link(r.hash);
  recordClock(2, CLOCK2, r.hash, ok ? 'COMPLETED' : `UNEXPECTED (${rc.status})`, 'GUARDIAN');
}

/** Every wallet the recording spends from, with its target balance. Vault: clock 1's value (while PENDING) + spare. */
async function fundTargets(): Promise<{ name: string; address: Address; target: bigint; have: bigint; contract: boolean }[]> {
  const c1 = await clock(CLOCK1);
  const list: [string, Address, bigint, boolean][] = [
    ['SPEND_BROADCASTER', SB, KEY_TARGET, false],
    ['VAULT_BROADCASTER', VB, KEY_TARGET, false],
    ['GUARDIAN', GUARDIAN, KEY_TARGET, false],
    ['Spend account', SPEND, SPEND_TARGET, true],
    [`Vault account (clock 1 ${c1.statusName === 'PENDING' ? formatEther(c1.value) : '0'} + ${formatEther(VAULT_SPARE)} spare)`, VAULT, (c1.statusName === 'PENDING' ? c1.value : 0n) + VAULT_SPARE, true],
  ];
  return Promise.all(list.map(async ([name, address, target, contract]) => ({ name, address, target, contract, have: await pub.getBalance({ address }) })));
}
/** What OWNER needs: every shortfall, the gas to send each, and its own beats (cancel request + cancel, beat 3b). */
function ownerNeed(ts: Awaited<ReturnType<typeof fundTargets>>, gp: bigint) {
  const low = ts.filter((t) => t.have < t.target);
  const topUps = low.reduce((s, t) => s + (t.target - t.have), 0n);
  const sendGas = low.reduce((s, t) => s + (t.contract ? GAS.deploy : GAS.fund) * gp * 3n, 0n);
  const ownGas = 3n * GAS.pay * gp * 3n;
  return { topUps, sendGas, ownGas, total: topUps + sendGas + ownGas, count: low.length };
}

async function preflight() {
  banner('PREFLIGHT · Base Sepolia (84532)', C.cyan);
  const no: string[] = [];
  const check = (ok: boolean, label: string, detail: string) => { console.log(`  ${ok ? `${C.green}✔` : `${C.red}✘`}${C.x} ${label.padEnd(34)} ${detail}`); if (!ok) no.push(label); };
  const t0 = Date.now();
  const id = await pub.getChainId();
  const block = await pub.getBlock();
  check(id === net.chainId, 'RPC', `chain ${id}, block ${block.number}, ${Date.now() - t0} ms, ${rpcUrl(net).replace(/\/v2\/.*/, '/v2/…')}`);
  row('evidence', evFile!);
  const gp = await pub.getGasPrice();
  const c1 = await clock(CLOCK1), c2 = await clock(CLOCK2);
  const ts = await fundTargets();
  for (const t of ts) check(t.have >= t.target, `${t.name.split(' (')[0]} ${short(t.address)}`, `${formatEther(t.have)} ETH (target ${formatEther(t.target)}${t.name.includes('(') ? `: ${t.name.slice(t.name.indexOf('(') + 1, -1)}` : ''})`);
  const ownerBal = await pub.getBalance({ address: OWNER });
  const need = ownerNeed(ts, gp);
  check(ownerBal >= need.total, `OWNER ${short(OWNER)} covers top-ups`, `${formatEther(ownerBal)} ETH (needs ≥ ${formatEther(need.total)}: ${need.count} top-up(s) ${formatEther(need.topUps)} + send gas ${formatEther(need.sendGas)} + own beats ${formatEther(need.ownGas)})`);
  for (const [n, a, bw] of [['Vault', VAULT, VB], ['Spend', SPEND, SB]] as const) {
    const code = await pub.getCode({ address: a });
    const roles = await readRoles(pub as any, chain, a, n === 'Vault' && (await vaultOwner()).toLowerCase() !== OWNER.toLowerCase() ? GUARDIAN : OWNER);
    check(!!code && code !== '0x', `${n} ${short(a)} exists`, `${((code?.length ?? 2) - 2) / 2} bytes of code`);
    check(roles.owner.toLowerCase() === OWNER.toLowerCase() || (n === 'Vault' && c2.statusName === 'COMPLETED'), `${n} owner`, short(roles.owner));
    check(roles.broadcasters.some((x) => x.toLowerCase() === bw.toLowerCase()) && roles.recovery.toLowerCase() === GUARDIAN.toLowerCase(), `${n} broadcaster / guardian`, `${roles.broadcasters.map(short).join(',')} / ${short(roles.recovery)}`);
    const want = (ev[n.toLowerCase()].payees as string[]).map((x) => getAddress(x));
    const audit = await auditPermissions(pub as any, chain, a, roles.owner, { whitelist: { [NIYAM_PAY_SELECTOR]: want } });
    check(audit.ok, `${n} rules`, `${want.length} payee(s) whitelisted; no role holds native transfer/transfer/transferFrom/approve`);
  }
  const wl = await new GuardController(pub as any, undefined, SPEND, chain, OWNER).getFunctionWhitelistTargets(NIYAM_PAY_SELECTOR, OWNER);
  check(!wl.some((x: string) => x.toLowerCase() === LOOKALIKE.toLowerCase()) && wl.some((x: string) => x.toLowerCase() === PAYEE.toLowerCase()), 'beat 1/2 targets', `payee ${short(PAYEE)} listed; look-alike ${short(LOOKALIKE)} not listed`);
  const now = Number(block.timestamp);
  for (const [n, c] of [['Clock 1 (Vault payment)', c1], ['Clock 2 (guardian recovery)', c2]] as const) {
    const left = Number(c.releaseTime) - now;
    check(c.statusName === 'PENDING' || c.statusName === 'COMPLETED', n, `txId ${c.txId} ${c.statusName} · release ${ist(c.releaseTime)}${c.statusName === 'PENDING' ? (left > 0 ? ` · in ${dur(left)}` : ' · RELEASED') : ''}`);
  }
  big(no.length ? `NO-GO · ${no.join('; ')}` : 'GO', no.length ? C.red : C.green);
  if (no.length) process.exitCode = 1;
}

async function fund() {
  banner('FUND · OWNER tops up every role key and both accounts to the recording targets', C.cyan);
  const gp = await pub.getGasPrice();
  const ts = await fundTargets();
  const need = ownerNeed(ts, gp);
  const ownerBal = await pub.getBalance({ address: OWNER });
  row('OWNER', `${short(OWNER)} · ${formatEther(ownerBal)} ETH · needs ${formatEther(need.total)} for ${need.count} top-up(s) and its own beats`);
  if (ownerBal < need.total) die(`OWNER is short by ${formatEther(need.total - ownerBal)} ETH. Fund ${short(OWNER)} from a Base Sepolia faucet, then re-run.`);
  console.log();
  for (const t of ts) {
    if (t.have >= t.target) { row(t.name.split(' (')[0]!, `${formatEther(t.have)} ETH ≥ target ${formatEther(t.target)} — skipped`); continue; }
    const diff = t.target - t.have;
    const hash = await w(ownerA).sendTransaction({ to: t.address, value: diff, gas: t.contract ? GAS.deploy : GAS.fund });
    const rc = await waitFor(hash);
    const now = await pub.getBalance({ address: t.address, blockNumber: rc.blockNumber });
    row(t.name.split(' (')[0]!, `${formatEther(t.have)} + ${formatEther(diff)} → ${formatEther(now)} ETH ${rc.status === 'success' && now >= t.target ? `${C.green}ok${C.x}` : `${C.red}${rc.status}${C.x}`}`);
    link(hash);
  }
  row('OWNER after', `${formatEther(await pub.getBalance({ address: OWNER }))} ETH`);
}

/** With --record: evidence for the /proof page (pnpm proof-data picks up docs/onchain/clock-84532-*.json). */
function recordClock(clock: number, txId: bigint, hash: Hex, status: string, by: string) {
  if (!flag('--record')) return;
  mkdirSync('docs/onchain', { recursive: true });
  const at = new Date().toISOString();
  const file = `docs/onchain/clock-84532-${clock}-${at.replace(/[:.]/g, '-')}.json`;
  writeFileSync(file, JSON.stringify({ network: 'base-sepolia', chainId: net.chainId, vault: VAULT, clock, txId: txId.toString(), status, by, at, hash, link: txUrl(net, hash) }, null, 1) + '\n');
  row('Evidence', `${file} — then \`pnpm proof-data\` and commit`);
}

// ── helpers ───────────────────────────────────────────────────────────────────────────────────────
function lookalikeOf(a: Address): Address {
  const hex = a.slice(2).toLowerCase();
  return getAddress(`0x${hex.slice(0, -1)}${hex.at(-1) === '0' ? '1' : '0'}`);
}
/** Full address with the characters that differ from `other` highlighted: the one place a full address is shown. */
function highlight(a: string, other: string) {
  return [...a].map((ch, i) => (i >= 2 && ch.toLowerCase() !== other[i]!.toLowerCase() ? `${C.red}${C.b}${C.inv}${ch}${C.x}` : ch)).join('');
}
function fmtArg(x: unknown) {
  if (typeof x === 'string' && /^0x[0-9a-fA-F]{40}$/.test(x)) return x.toLowerCase() === LOOKALIKE.toLowerCase() ? `${short(x)} (the look-alike)` : x.toLowerCase() === GUARDIAN.toLowerCase() ? `${short(x)} (the guardian)` : short(x);
  if (typeof x === 'string' && x.toLowerCase() === NIYAM_PAY_SELECTOR.toLowerCase()) return 'niyamPay';
  return String(x);
}
function die(msg: string): never { console.error(`\n  ${C.red}${C.b}STOP:${C.x} ${msg}\n`); process.exit(1); }

const cmds: Record<string, () => Promise<void>> = { preflight, fund, beat1, beat2, beat3a, cancel, clocks, beat3b, beat3c };
if (!cmds[cmd]) { console.log(`usage: pnpm demo <${Object.keys(cmds).join('|')}>`); process.exit(cmd === 'help' ? 0 : 1); }
cmds[cmd]!().catch((e) => die(String((e as Error)?.message ?? e).split('\n')[0]!));
