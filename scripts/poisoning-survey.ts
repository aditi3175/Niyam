/**
 * Address-poisoning survey on Base: how often do active EOAs carry look-alike pairs, and how many have actually
 * signed a payment to one?
 *
 * Usage: pnpm survey [--n 40] [--blocks 80] [--window-days 30] [--seed niyam-survey-1] [--tip <block>]
 *                    [--until <ISO time>] [--date <YYYY-MM-DD>]
 *
 * --until: stop cleanly at that time with whatever subjects are done, and write the result with the real n.
 * A subject still being read at the deadline is dropped, not half-counted. --date names the output files
 * (default: today, UTC); pass the original date with --tip to resume a run across midnight.
 *
 * Sampling method (reproducible from --seed and --tip):
 *  1. tip = --tip, or the chain head when the run starts. The window is the last --window-days days of blocks
 *     before it (Base: 2 s blocks, 43,200 a day).
 *  2. A seeded PRNG (mulberry32 over FNV-1a of the seed) picks --blocks distinct block numbers in that window.
 *  3. Candidates: every sender of a transaction in those blocks (L1 deposit transactions excluded), de-duplicated,
 *     then shuffled with the same PRNG.
 *  4. Kept, in order, until --n subjects: plain EOAs (no code, not EIP-7702-delegated) with nonce ≤ 2,000 whose
 *     full history up to tip reads complete and holds 20 to 2,000 transfers. Every rejection is recorded with its
 *     reason.
 * Each subject is read with @niyam/reader at the client's paced free-tier rate and authored with @niyam/author.
 *
 * Measured per subject:
 *  - high-severity look-alike pairs (shared prefix + suffix ≥ 7 hex characters);
 *  - poisoned: a high pair the subject SIGNED payments to on both sides (verdict paid-both). The side that first
 *    appeared later is the suspected look-alike; the value sent to it is summed (ETH exactly, USDC and USDbC at
 *    face value, other tokens counted but not priced);
 *  - pattern-confirmed: the suspect side first appeared in an interaction the subject did not sign (a spoof)
 *    before the subject's first payment to it.
 *
 * Output: docs/survey/poisoning-<date>.json and .md with addresses truncated; docs/survey/poisoning-<date>.full.json
 * (gitignored) with full addresses, for re-checking. Progress is appended as it goes, so a crashed run resumes.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { readEnvKey } from '@niyam/config/server-env';
import { readHistory, Rpc, kindOf, CoverageError, ALCHEMY_HOSTS, type History } from '@niyam/reader';
import { authorRulebook, type Rulebook } from '@niyam/author';

const arg = (k: string, d: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1]! : d; };
const N = Number(arg('n', '40'));
const BLOCKS = Number(arg('blocks', '80'));
const DAYS = Number(arg('window-days', '30'));
const SEED = arg('seed', 'niyam-survey-1');
const UNTIL = arg('until', '') ? Date.parse(arg('until', '')) : Infinity;
if (Number.isNaN(UNTIL)) { console.error(`--until ${arg('until', '')} is not a time (use ISO, e.g. 2026-12-05T12:00:00+05:30).`); process.exit(1); }
const MIN_T = 20, MAX_T = 2_000, MAX_NONCE = 2_000;
const STABLES: Record<string, string> = { '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913': 'USDC', '0xd9aaec86b65d86f6a7b5b1b0c42ffa531710b6ca': 'USDbC' };

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const lc = (a: string) => a.toLowerCase();
const hex = (n: number) => `0x${n.toString(16)}`;

function rng(seed: string) {
  let h = 0x811c9dc5;
  for (const c of seed) { h ^= c.charCodeAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
  let a = h;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const key = readEnvKey('ALCHEMY_API_KEY');
if (!key) { console.error('ALCHEMY_API_KEY is not set (repo-root .env).'); process.exit(1); }
const rpc = new Rpc({ url: ALCHEMY_HOSTS.base + key });

const tip = Number(arg('tip', '0')) || Number(BigInt(await rpc.call<string>('eth_blockNumber')));
const windowBlocks = DAYS * 43_200;
const fromBlock = tip - windowBlocks;
const date = arg('date', new Date().toISOString().slice(0, 10));
const outDir = 'docs/survey';
mkdirSync(outDir, { recursive: true });
const base = `${outDir}/poisoning-${date}`;
const progress = `${base}.progress.jsonl`;
const method = { seed: SEED, tipBlock: tip, window: { fromBlock, toBlock: tip, days: DAYS }, sampledBlocks: BLOCKS, target: N,
  filter: `plain EOA, nonce ≤ ${MAX_NONCE}, complete history with ${MIN_T}–${MAX_T} transfers`, provider: 'alchemy (free tier, paced)', network: 'base' };

// ── 1–3: sample blocks, collect senders, shuffle ────────────────────────────────────────────────────
const r = rng(SEED);
const picked = new Set<number>();
while (picked.size < BLOCKS) picked.add(fromBlock + 1 + Math.floor(r() * windowBlocks));
const blocks = [...picked].sort((a, b) => a - b);
const full = await rpc.batch<any>(blocks.map((b) => ({ method: 'eth_getBlockByNumber', params: [hex(b), true] })));
const seen = new Set<string>();
const candidates: string[] = [];
full.forEach((blk) => { for (const tx of blk?.transactions ?? []) if (tx.type !== '0x7e' && !seen.has(lc(tx.from))) { seen.add(lc(tx.from)); candidates.push(lc(tx.from)); } });
for (let i = candidates.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [candidates[i], candidates[j]] = [candidates[j]!, candidates[i]!]; }
console.log(`tip ${tip}; window ${fromBlock}–${tip}; ${blocks.length} blocks → ${candidates.length} distinct senders`);

// ── resume ─────────────────────────────────────────────────────────────────────────────────────────
type Row = Record<string, any>;
const done = new Map<string, Row>();
if (existsSync(progress)) for (const l of readFileSync(progress, 'utf8').split('\n').filter(Boolean)) { const x = JSON.parse(l); if (x.tipBlock === tip && x.seed === SEED) done.set(x.address, x); }
const record = (row: Row) => { const x = { ...row, tipBlock: tip, seed: SEED }; done.set(row.address, x); appendFileSync(progress, JSON.stringify(x) + '\n'); };
const kept = () => [...done.values()].filter((x) => x.status === 'kept').length;

// ── 4: filter and measure ──────────────────────────────────────────────────────────────────────────
let stopReason = 'target reached';
const DEADLINE = Symbol('deadline');
/** Resolves to DEADLINE at --until, so a long read cannot run past it. */
const deadline = () => new Promise<typeof DEADLINE>((res) => { if (UNTIL !== Infinity) setTimeout(() => res(DEADLINE), Math.max(0, UNTIL - Date.now())).unref(); });
if (UNTIL !== Infinity) console.log(`stops at ${new Date(UNTIL).toISOString()} with whatever is done`);
for (const a of candidates) {
  if (kept() >= N) break;
  if (Date.now() >= UNTIL) { stopReason = `deadline ${new Date(UNTIL).toISOString()}`; break; }
  if (done.has(a)) continue;
  const [code, nonceHex] = await Promise.all([rpc.call<string>('eth_getCode', [a, hex(tip)]), rpc.call<string>('eth_getTransactionCount', [a, hex(tip)])]);
  const kind = kindOf(code as `0x${string}`), nonce = Number(BigInt(nonceHex));
  if (kind !== 'eoa') { record({ address: a, status: 'rejected', reason: kind }); continue; }
  if (nonce > MAX_NONCE) { record({ address: a, status: 'rejected', reason: `nonce ${nonce} > ${MAX_NONCE}` }); continue; }
  const t0 = Date.now();
  let h: History;
  try {
    const got = await Promise.race([readHistory(a, 'base', { apiKey: key, toBlock: tip, maxTransfers: MAX_T }), deadline()]);
    if (got === DEADLINE) { stopReason = `deadline ${new Date(UNTIL).toISOString()} (subject ${short(a)} was mid-read and is not counted)`; break; }
    h = got;
  }
  catch (e) { record({ address: a, status: 'rejected', reason: e instanceof CoverageError ? `coverage: ${e.message}` : `error: ${(e as Error).message.slice(0, 160)}` }); continue; }
  if (h.transfers.length < MIN_T) { record({ address: a, status: 'rejected', reason: `${h.transfers.length} transfers < ${MIN_T}` }); continue; }
  if (!h.coverage.complete) { record({ address: a, status: 'rejected', reason: `incomplete: ${h.coverage.gaps.map((g) => g.reason).join('; ').slice(0, 160)}` }); continue; }
  const rb = authorRulebook(h);
  const row: Row = { ...measure(a, h, rb), seconds: Math.round((Date.now() - t0) / 1000) };
  record(row);
  console.log(`[${kept()}/${N}] ${short(a)} transfers=${h.transfers.length} high=${row.highPairs} poisoned=${row.poisoned} ${row.seconds}s`);
}

function measure(a: string, h: History, rb: Rulebook): Row {
  const high = rb.hazards.filter((z) => z.severity === 'high');
  const poisonedPairs = high.filter((z) => z.verdict === 'paid-both').map((z) => {
    const s = z.suspect!;
    const paid = h.transfers.filter((t) => t.direction === 'out' && t.initiatedBySubject && lc(t.to) === lc(s) && BigInt(t.value) > 0n);
    const firstPay = Math.min(...paid.map((t) => t.timestamp));
    const firstSeen = z.signed[s]!.firstSeen;
    const firstUnsigned = h.transfers.filter((t) => (lc(t.from) === lc(s) || lc(t.to) === lc(s)) && !t.initiatedBySubject).reduce((m, t) => Math.min(m, t.timestamp), Infinity);
    const stable: Record<string, number> = {};
    let otherTokenPayments = 0;
    for (const t of paid.filter((x) => x.kind === 'erc20')) {
      const sym = STABLES[lc(t.token!)];
      if (sym) stable[sym] = (stable[sym] ?? 0) + Number(BigInt(t.value)) / 1e6; else otherTokenPayments++;
    }
    return {
      genuine: lc(z.a) === lc(s) ? z.b : z.a, suspect: s, sharedPrefix: z.sharedPrefix, sharedSuffix: z.sharedSuffix,
      paymentsToSuspect: paid.length, ethToSuspectWei: paid.filter((t) => t.kind === 'native').reduce((x, t) => x + BigInt(t.value), 0n).toString(),
      stableToSuspect: stable, otherTokenPayments, firstPaymentToSuspect: firstPay, suspectFirstSeen: firstSeen,
      patternConfirmed: firstUnsigned < firstPay,
    };
  });
  return {
    address: a, status: 'kept', transfers: h.transfers.length, nonce: h.nonce, counterparties: Object.keys(h.counterparties).length,
    pairs: rb.hazards.length, highPairs: high.length,
    planted: high.filter((z) => z.verdict === 'planted').length,
    poisoned: poisonedPairs.length > 0, poisonedPairs,
  };
}

// ── report ─────────────────────────────────────────────────────────────────────────────────────────
if (kept() < N && stopReason === 'target reached') stopReason = 'candidates exhausted';
const rows = [...done.values()];
const keptRows = rows.filter((x) => x.status === 'kept');
const poisoned = keptRows.filter((x) => x.poisoned);
const pairs = poisoned.flatMap((x) => x.poisonedPairs);
const ethWei = pairs.reduce((s: bigint, p: any) => s + BigInt(p.ethToSuspectWei), 0n);
const stable = pairs.reduce((s: Record<string, number>, p: any) => { for (const [k, v] of Object.entries(p.stableToSuspect as Record<string, number>)) s[k] = (s[k] ?? 0) + v; return s; }, {});
const summary = {
  subjects: keptRows.length,
  target: N,
  stopReason,
  withHighPair: keptRows.filter((x) => x.highPairs > 0).length,
  withPlantedPair: keptRows.filter((x) => x.planted > 0).length,
  poisoned: poisoned.length,
  poisonedPatternConfirmed: poisoned.filter((x) => x.poisonedPairs.some((p: any) => p.patternConfirmed)).length,
  paymentsToLookalikes: pairs.reduce((s: number, p: any) => s + p.paymentsToSuspect, 0),
  ethToLookalikes: (Number(ethWei) / 1e18).toFixed(6),
  stableToLookalikes: Object.fromEntries(Object.entries(stable).map(([k, v]) => [k, v.toFixed(2)])),
  unpricedTokenPaymentsToLookalikes: pairs.reduce((s: number, p: any) => s + p.otherTokenPayments, 0),
  rejected: rows.filter((x) => x.status === 'rejected').reduce((m: Record<string, number>, x) => { const k = String(x.reason).split(/[:\d]/)[0]!.trim() || 'other'; m[k] = (m[k] ?? 0) + 1; return m; }, {}),
};
const truncate = (x: any): any => JSON.parse(JSON.stringify(x).replace(/0x[0-9a-fA-F]{40}(?![0-9a-fA-F])/g, (m) => short(m)));
const result = { recordedAt: new Date().toISOString(), method, summary, subjects: keptRows, rejected: rows.filter((x) => x.status === 'rejected') };
writeFileSync(`${base}.full.json`, JSON.stringify(result, null, 1) + '\n');
writeFileSync(`${base}.json`, JSON.stringify(truncate(result), null, 1) + '\n');

const md = `# Address-poisoning survey, Base, ${date}

Measured by \`scripts/poisoning-survey.ts\` (seed \`${SEED}\`, tip block ${tip}). Addresses are truncated.

## Method
- Window: blocks ${fromBlock.toLocaleString()}–${tip.toLocaleString()} (the ${DAYS} days before the tip). ${BLOCKS} blocks picked by a seeded PRNG.
- Candidates: senders of the transactions in those blocks, L1 deposits excluded, shuffled with the same PRNG.
- Kept: ${method.filter}. ${keptRows.length} kept, ${rows.length - keptRows.length} rejected (${Object.entries(summary.rejected).map(([k, v]) => `${k}: ${v}`).join(', ')}).
- High-severity pair: two counterparties sharing prefix + suffix ≥ 7 hex characters.
- Poisoned: the subject signed payments to both sides of a high pair. The side that first appeared later is the suspected look-alike. "Pattern-confirmed": that side first appeared in an interaction the subject did not sign (a spoof) before the first payment to it.
- Stopped: ${keptRows.length} of the ${N} targeted subjects were done (${stopReason}). n = ${keptRows.length}.
- Bias: senders in recent blocks over-represent active wallets and bots; the 20–2,000 transfer filter removes the largest bots and the emptiest wallets. ${keptRows.length} subjects is a small sample: read the counts, not a population rate.

## Result
| | |
|---|---|
| Subjects | ${summary.subjects} |
| With ≥1 high-severity look-alike pair | ${summary.withHighPair} |
| …of which a pair is planted (never signed to) | ${summary.withPlantedPair} |
| Signed a payment to a look-alike (poisoned) | ${summary.poisoned} (${summary.poisonedPatternConfirmed} pattern-confirmed) |
| Payments to look-alikes | ${summary.paymentsToLookalikes} |
| Value sent to look-alikes | ${summary.ethToLookalikes} ETH${Object.entries(summary.stableToLookalikes).map(([k, v]) => `, ${v} ${k}`).join('')}${summary.unpricedTokenPaymentsToLookalikes ? `, plus ${summary.unpricedTokenPaymentsToLookalikes} unpriced token payment(s)` : ''} |

## Subjects
| Subject | Transfers | Pairs (high) | Planted | Poisoned |
|---|---|---|---|---|
${keptRows.map((x) => `| \`${short(x.address)}\` | ${x.transfers} | ${x.pairs} (${x.highPairs}) | ${x.planted} | ${x.poisoned ? x.poisonedPairs.map((p: any) => `yes: ${p.paymentsToSuspect} payment(s) to \`${short(p.suspect)}\` (look-alike of \`${short(p.genuine)}\`)${p.patternConfirmed ? ', pattern-confirmed' : ''}`).join('; ') : 'no'} |`).join('\n')}

Raw results: \`poisoning-${date}.json\` (truncated). The full-address file stays local (gitignored).
`;
writeFileSync(`${base}.md`, md);
console.log('\nSUMMARY', JSON.stringify(summary, null, 1));
console.log(`wrote ${base}.json, ${base}.md (and the local ${base}.full.json)`);
