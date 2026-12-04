/**
 * The broadcaster's side of the web provisioning flow (ARCHITECTURE §7.2): submit a package of config batches the
 * owner signed in the browser, in order, then read every role back.
 *
 *   pnpm submit-signed -- --file vault-signed.json [--network base --confirm-mainnet]
 *
 * The broadcaster key is whichever of VAULT_BROADCASTER_PRIVATE_KEY / SPEND_BROADCASTER_PRIVATE_KEY in .env matches
 * the broadcaster the package names. Prints addresses and hashes only, never a key.
 */
import { createPublicClient, createWalletClient, http, type Hex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { base, baseSepolia } from 'viem/chains';
import { existsSync, readFileSync } from 'node:fs';
import { NETWORKS, rpcUrl, txUrl, type NetworkKey } from '@niyam/config';
import { submitPackage, packageFromJson, auditPermissions, type Ctx } from '@niyam/chain';

const argv = process.argv.slice(2);
const arg = (k: string) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : undefined);
const networkKey = (arg('--network') ?? 'base-sepolia') as NetworkKey;
const net = NETWORKS[networkKey];
if (!net) fail(`Unknown --network ${networkKey}.`);
if (networkKey === 'base' && !argv.includes('--confirm-mainnet')) fail('Base mainnet needs --confirm-mainnet.');
const file = arg('--file');
if (!file) fail('Pass --file <signed package>.');
const pkg = packageFromJson(readFileSync(file!, 'utf8'));
if (pkg.chainId !== net!.chainId) fail(`The package is for chain ${pkg.chainId}; pass the matching --network.`);

if (existsSync('.env')) process.loadEnvFile('.env');
const acct = ['VAULT_BROADCASTER_PRIVATE_KEY', 'SPEND_BROADCASTER_PRIVATE_KEY']
  .map((n) => process.env[n]).filter((v): v is string => !!v && /^0x[0-9a-fA-F]{64}$/.test(v))
  .map((v) => privateKeyToAccount(v as Hex)).find((a) => a.address.toLowerCase() === pkg.broadcaster.toLowerCase());
if (!acct) fail(`No broadcaster key in .env matches ${pkg.broadcaster}, the broadcaster this package names.`);

const chain = networkKey === 'base' ? base : baseSepolia;
const transport = http(rpcUrl(net!), { timeout: 30_000, retryCount: 3 });
const pub = createPublicClient({ chain, transport });
const ctx: Ctx = { pub: pub as any, chain, net: net!, account: pkg.account, owner: pkg.owner };

console.log(`Submitting ${pkg.batches.length} ${pkg.profile} batch(es) to ${pkg.account} as ${acct!.address}. Signatures expire at ${new Date(Number(pkg.deadline) * 1000).toISOString()}.`);
const ok = await submitPackage(ctx, pkg, createWalletClient({ chain, transport, account: acct! }), acct!.address, ({ kind, part, parts, status, hash, receipt }) => {
  console.log(`${status === 'COMPLETED' ? 'PASS' : 'FAIL'} ${kind} ${part}/${parts}: ${status}, gas ${receipt.gasUsed}  ${txUrl(net!, hash)}`);
});
if (!ok) fail('A batch did not complete; the rest were not sent.');
const audit = await auditPermissions(pub as any, chain, pkg.account, pkg.owner, { whitelist: {} });
console.log(audit.notes.join('\n'));
if (!audit.ok) fail('A role holds a forbidden selector: this account is NOT protected.');
console.log('Read back: no role holds native transfer, transfer, transferFrom or approve.');

function fail(msg: string): never { console.error(`\nERROR: ${msg}`); process.exit(1); }
