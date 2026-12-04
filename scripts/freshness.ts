/**
 * Freshness gate — ARCHITECTURE §11 item 5.
 *
 * Re-checks the §3 facts the design stands on and exits non-zero if any has drifted:
 *   1. Bytecode exists at BasicFactory, BasicAccount and EngineBlox on Base and Base Sepolia,
 *      and matches the size + keccak256 fingerprint pinned in @niyam/config.
 *   2. BasicFactory.implementation() still points at the configured BasicAccount.
 *   3. npm `latest` for @bloxchain/sdk and @bloxchain/contracts equals the pinned versions,
 *      and the installed versions equal the pins.
 *   4. The configured BasicFactory address (and the rest of the catalog) matches the official
 *      catalog shipped in the installed package AND in the latest published package, and both
 *      Base networks are still declared official there.
 *   5. The same, against the source the prize page links as official: official-deployed-addresses.json on the
 *      main branch of PracticalParticle/Bloxchain-Protocol on GitHub. Catalog id, all six addresses one by one,
 *      and the base-sepolia (84532) entry; prints the file's `updated` date.
 *
 * Run before the video and before submission. Network failures count as failures.
 */
import { createRequire } from 'node:module';
import { createPublicClient, http, keccak256, getAddress, parseAbi, type Address } from 'viem';
import {
  BLOXCHAIN_CONTRACTS,
  CATALOG_ID,
  CODE_FINGERPRINTS,
  NETWORKS,
  PINNED_PACKAGES,
  rpcUrl,
  type BloxchainContract,
  type NetworkConfig,
} from '@niyam/config';

const require = createRequire(import.meta.url);

type Result = { ok: boolean; check: string; detail: string };
const results: Result[] = [];
const record = (ok: boolean, check: string, detail: string) => results.push({ ok, check, detail });
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const errMsg = (e: unknown): string => (e instanceof Error ? (e.message.split('\n')[0] ?? e.message) : String(e));

async function fetchJson(url: string): Promise<any> {
  const res = await fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} from ${url}`);
  return res.json();
}

// ── 1 & 2: on-chain ────────────────────────────────────────────────────────────────────────────
async function checkChain(net: NetworkConfig) {
  const client = createPublicClient({ transport: http(rpcUrl(net), { timeout: 20_000, retryCount: 2 }) });
  const tag = `${net.name} (${net.chainId})`;

  try {
    const chainId = await client.getChainId();
    record(chainId === net.chainId, `${tag}: RPC chain id`, `${chainId}`);
    if (chainId !== net.chainId) return;
  } catch (e) {
    record(false, `${tag}: RPC reachable`, errMsg(e));
    return;
  }

  for (const name of Object.keys(CODE_FINGERPRINTS) as (keyof typeof CODE_FINGERPRINTS)[]) {
    const address = net.contracts[name];
    const want = CODE_FINGERPRINTS[name];
    try {
      const code = await client.getCode({ address });
      const bytes = code ? (code.length - 2) / 2 : 0;
      if (!code || bytes === 0) {
        record(false, `${tag}: ${name} bytecode`, `NO CODE at ${address}`);
        continue;
      }
      const hash = keccak256(code);
      const ok = bytes === want.bytes && same(hash, want.keccak256);
      record(
        ok,
        `${tag}: ${name} bytecode`,
        ok
          ? `${bytes.toLocaleString('en-US')} bytes, hash matches`
          : `CHANGED: ${bytes} bytes ${hash} (pinned ${want.bytes} bytes ${want.keccak256})`,
      );
    } catch (e) {
      record(false, `${tag}: ${name} bytecode`, errMsg(e));
    }
  }

  try {
    const impl = await client.readContract({
      address: net.contracts.BasicFactory,
      abi: parseAbi(['function implementation() view returns (address)']),
      functionName: 'implementation',
    });
    const ok = same(impl, net.contracts.BasicAccount);
    record(ok, `${tag}: BasicFactory.implementation()`, ok ? `→ BasicAccount ${impl}` : `CHANGED: → ${impl}`);
  } catch (e) {
    record(false, `${tag}: BasicFactory.implementation()`, errMsg(e));
  }
}

// ── 3: npm ─────────────────────────────────────────────────────────────────────────────────────
async function checkNpm() {
  for (const [pkg, pinned] of Object.entries(PINNED_PACKAGES)) {
    try {
      const tags = await fetchJson(`https://registry.npmjs.org/-/package/${pkg}/dist-tags`);
      const latest: string = tags.latest;
      record(latest === pinned, `npm: ${pkg} latest`, latest === pinned ? `${latest} = pinned` : `CHANGED: latest is ${latest}, pinned ${pinned}`);
    } catch (e) {
      record(false, `npm: ${pkg} latest`, errMsg(e));
    }
    try {
      const installed: string = require(`${pkg}/package.json`).version;
      record(installed === pinned, `installed: ${pkg}`, installed === pinned ? `${installed} = pinned` : `MISMATCH: installed ${installed}, pinned ${pinned}`);
    } catch (e) {
      record(false, `installed: ${pkg}`, errMsg(e));
    }
  }
}

// ── 4: catalog / factory address ───────────────────────────────────────────────────────────────
function checkCatalog(source: string, file: any) {
  const catalog = file?.catalog;
  if (!catalog || catalog.id !== CATALOG_ID) {
    record(false, `${source}: catalog id`, `CHANGED: ${catalog?.id ?? 'missing'} (expected ${CATALOG_ID})`);
  } else {
    record(true, `${source}: catalog id`, `${catalog.id} (file updated ${file.updated})`);
  }
  const contracts = catalog?.contracts ?? {};
  for (const name of Object.keys(BLOXCHAIN_CONTRACTS) as BloxchainContract[]) {
    const official: string | null | undefined = contracts[name]?.address;
    const ours: Address = BLOXCHAIN_CONTRACTS[name];
    const ok = !!official && same(official, ours);
    // The factory is the one the brief singles out; report it by name, the rest as one line.
    if (name === 'BasicFactory' || !ok) {
      record(ok, `${source}: ${name} address`, ok ? getAddress(ours) : `CHANGED: catalog ${official}, config ${ours}`);
    }
  }
  const allOthers = (Object.keys(BLOXCHAIN_CONTRACTS) as BloxchainContract[])
    .filter((n) => n !== 'BasicFactory')
    .every((n) => contracts[n]?.address && same(contracts[n].address, BLOXCHAIN_CONTRACTS[n]));
  if (allOthers) record(true, `${source}: other 5 catalog addresses`, 'match config');

  for (const net of Object.values(NETWORKS)) {
    const row = file?.networks?.[net.key];
    const ok = row?.status === 'official' && row?.chainId === net.chainId && row?.catalog === CATALOG_ID;
    record(ok, `${source}: ${net.key} declared official`, ok ? `chainId ${row.chainId}, ${row.catalog}` : `CHANGED: ${JSON.stringify(row ?? null)}`);
  }
}

async function checkCatalogs() {
  try {
    checkCatalog('installed catalog', require('@bloxchain/contracts/official-deployed-addresses.json'));
  } catch (e) {
    record(false, 'installed catalog', errMsg(e));
  }
  try {
    const meta = await fetchJson('https://registry.npmjs.org/@bloxchain/contracts/latest');
    const file = await fetchJson(
      `https://cdn.jsdelivr.net/npm/@bloxchain/contracts@${meta.version}/official-deployed-addresses.json`,
    );
    checkCatalog(`published catalog @${meta.version}`, file);
  } catch (e) {
    record(false, 'published catalog', errMsg(e));
  }
}

// ── 5: the official source on GitHub ─────────────────────────────────────────────────────────────
export const GITHUB_CATALOG_URL = 'https://raw.githubusercontent.com/PracticalParticle/Bloxchain-Protocol/main/official-deployed-addresses.json';

async function checkGitHub() {
  const src = 'GitHub main';
  let file: any;
  try {
    file = await fetchJson(GITHUB_CATALOG_URL);
  } catch (e) {
    record(false, `${src}: fetch official-deployed-addresses.json`, errMsg(e));
    return;
  }
  record(typeof file?.updated === 'string', `${src}: file "updated"`, file?.updated ?? 'MISSING');
  const id = file?.catalog?.id;
  record(id === CATALOG_ID, `${src}: catalog id`, id === CATALOG_ID ? id : `CHANGED: ${id ?? 'missing'} (config ${CATALOG_ID})`);
  for (const name of Object.keys(BLOXCHAIN_CONTRACTS) as BloxchainContract[]) {
    const official: string | undefined = file?.catalog?.contracts?.[name]?.address;
    const ours = BLOXCHAIN_CONTRACTS[name];
    const ok = !!official && same(official, ours);
    record(ok, `${src}: ${name}`, ok ? getAddress(ours) : `CHANGED: GitHub ${official ?? 'missing'}, config ${ours}`);
  }
  const net = NETWORKS['base-sepolia'];
  const row = file?.networks?.[net.key];
  const ok = row?.status === 'official' && row?.chainId === net.chainId && row?.catalog === CATALOG_ID;
  record(ok, `${src}: base-sepolia (84532) entry`, ok ? `official, chainId ${row.chainId}, ${row.catalog}${row.mirroredAt ? `, mirrored ${row.mirroredAt}` : ''}` : `CHANGED: ${JSON.stringify(row ?? null)}`);
}

// ── run ────────────────────────────────────────────────────────────────────────────────────────
console.log(`Niyam freshness gate — ${new Date().toISOString()}\n`);
await Promise.all([...Object.values(NETWORKS).map(checkChain), checkNpm(), checkCatalogs(), checkGitHub()]);

const order = (r: Result) => (r.check.startsWith('Base (') ? 0 : r.check.startsWith('Base Sepolia') ? 1 : r.check.startsWith('npm') || r.check.startsWith('installed:') ? 2 : r.check.startsWith('GitHub') ? 4 : 3);
results.sort((a, b) => order(a) - order(b));
const width = Math.max(...results.map((r) => r.check.length));
for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.check.padEnd(width)}  ${r.detail}`);

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed.`);
if (failed) {
  console.error(`FRESHNESS GATE FAILED: ${failed} fact(s) in ARCHITECTURE §3 have drifted. Do not record or submit until resolved.`);
  process.exit(1);
}
console.log('All §3 facts still hold.');
