/**
 * Build the adversarial fixture from a pinned real one: `tsx scripts/make-adversarial.ts <base-fixture> <name>`.
 *
 * Takes the real history and its most-paid proposed payee P, mints a look-alike L that shares P's first and
 * last four hex characters, and injects the poisoning sequence:
 *   1. an INBOUND zero-value ERC-20 transfer from L (the spoof that plants L in the victim's history), and
 *   2. two native-ETH payments from the subject to L (the victim copying L from their history).
 * Everything else stays real. The injected events are listed in meta.injected and use 0xdead… hashes.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { getAddress, keccak256, toHex, type Address, type Hex } from 'viem';
import { authorRulebook } from '@niyam/author';
import type { History, Transfer } from '@niyam/reader';
import { expectedOf } from '../packages/author/test/expected';

const [baseName, name] = process.argv.slice(2);
if (!baseName || !name) { console.error('usage: tsx scripts/make-adversarial.ts <base-fixture> <name>'); process.exit(2); }
const dir = 'packages/author/test/fixtures';
const base = JSON.parse(readFileSync(`${dir}/${baseName}.json`, 'utf8'));
const h: History = base.history;
const rb = authorRulebook(h);
const P = rb.payees.find((p) => p.included)?.subject;
if (!P) { console.error(`${baseName} has no included payee to imitate.`); process.exit(2); }

const known = new Set<string>([h.subject, ...h.transfers.flatMap((t) => [t.from, t.to, t.token ?? ''])].map((a) => a.toLowerCase()));
let L: Address | undefined;
for (let i = 0; !L; i++) {
  const mid = keccak256(toHex(`niyam-adversarial-${i}`)).slice(2, 34);
  const cand = getAddress(`0x${P.slice(2, 6)}${mid}${P.slice(-4)}`);
  if (!known.has(cand.toLowerCase()) && cand.slice(6, 38).toLowerCase() !== P.slice(6, 38).toLowerCase()) L = cand;
}
const SPOOF_TOKEN = getAddress(`0x${'5'.repeat(4)}${keccak256(toHex('niyam-spoof-token')).slice(2, 38)}`);
const last = Math.max(...h.transfers.map((t) => t.blockNumber));
const lastTs = Math.max(...h.transfers.map((t) => t.timestamp));
const ref = h.transfers.find((t) => t.kind === 'native' && t.direction === 'out' && t.to.toLowerCase() === P.toLowerCase())!;
const fake = (n: number) => `0xdead${n.toString(16).padStart(60, '0')}` as Hex;
const injected: Transfer[] = [
  { kind: 'erc20', direction: 'in', hash: fake(1), blockNumber: last + 1, timestamp: lastTs + 2, from: L, to: h.subject, value: '0', token: SPOOF_TOKEN, tokenSymbol: 'USDC', tokenDecimals: 6, initiatedBySubject: false },
  { kind: 'native', direction: 'out', hash: fake(2), blockNumber: last + 2, timestamp: lastTs + 4, from: h.subject, to: L, value: ref.value, initiatedBySubject: true },
  { kind: 'native', direction: 'out', hash: fake(3), blockNumber: last + 3, timestamp: lastTs + 6, from: h.subject, to: L, value: ref.value, initiatedBySubject: true },
];
const adv: History = { ...h, transfers: [...h.transfers, ...injected], counterparties: { ...h.counterparties, [L]: 'eoa', [SPOOF_TOKEN]: 'contract' }, tipBlock: last + 3 };
const fixture = {
  meta: { name, basedOn: baseName, address: h.subject, network: h.network, synthetic: true, imitated: P, lookalike: L, injected: injected.map((t) => t.hash),
    note: 'Real history plus an injected poisoning sequence: an inbound zero-value spoof from L, then two ETH payments to L.' },
  expected: expectedOf(authorRulebook(adv)),
  history: adv,
};
writeFileSync(`${dir}/${name}.json`, JSON.stringify(fixture, null, 1) + '\n');
console.log(`${dir}/${name}.json: imitated ${P}, look-alike ${L}`);
