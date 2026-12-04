/**
 * Pin a real history as a test fixture: `pnpm record-fixture <address> <base|base-sepolia> <name> [--to-block N]`.
 *
 * Reads ALCHEMY_API_KEY (only that key) from the environment or the root .env. The fixture stores the reader's
 * History at a fixed tip block, plus the payee/target sets the author proposed at recording time, so tests
 * run offline and any change to the author's output is a visible diff. Review `expected` before committing.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { readEnvKey } from '@niyam/config/server-env';
import { NETWORKS, type NetworkKey } from '@niyam/config';
import { readHistory } from '@niyam/reader';
import { authorRulebook } from '@niyam/author';
import { expectedOf } from '../packages/author/test/expected';

const [address, network, name] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const toArg = process.argv.indexOf('--to-block');
if (!address || !network || !name || !(network in NETWORKS)) {
  console.error('usage: pnpm record-fixture <address> <base|base-sepolia> <name> [--to-block N]');
  process.exit(2);
}
const apiKey = readEnvKey('ALCHEMY_API_KEY');
if (!apiKey) { console.error('ALCHEMY_API_KEY is not set (env or root .env).'); process.exit(2); }

const h = await readHistory(address, network as NetworkKey, { apiKey, toBlock: toArg > 0 ? Number(process.argv[toArg + 1]) : undefined });
const rb = authorRulebook(h);
const fixture = {
  meta: { name, address: h.subject, network, tipBlock: h.tipBlock, recordedAt: h.fetchedAt, source: 'alchemy', synthetic: false },
  expected: expectedOf(rb),
  history: h,
};
mkdirSync('packages/author/test/fixtures', { recursive: true });
const path = `packages/author/test/fixtures/${name}.json`;
writeFileSync(path, JSON.stringify(fixture, null, 1) + '\n');
console.log(`${path}: ${h.transfers.length} transfers, ${h.calls.length} calls, ${h.approvals.length} approvals, tip ${h.tipBlock}, complete=${h.coverage.complete}`);
console.log(`  payees ${fixture.expected.includedPayees.length} included / ${rb.payees.length}; targets ${fixture.expected.includedTargets.length} included / ${rb.targets.length}; hazards ${rb.hazards.length}`);
for (const g of h.coverage.gaps) console.log(`  GAP ${g.source} ${g.fromBlock}-${g.toBlock}: ${g.reason}`);

