/**
 * Recompute each fixture's `expected` from its pinned history (no network). Run after a deliberate author
 * change, then review the diff of the `expected` blocks before committing.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { authorRulebook } from '@niyam/author';
import { expectedOf } from '../packages/author/test/expected';
const dir = 'packages/author/test/fixtures';
for (const f of readdirSync(dir).filter((x) => x.endsWith('.json'))) {
  const fx = JSON.parse(readFileSync(`${dir}/${f}`, 'utf8'));
  fx.expected = expectedOf(authorRulebook(fx.history));
  writeFileSync(`${dir}/${f}`, JSON.stringify(fx, null, 1) + '\n');
  console.log(f, JSON.stringify({ payees: fx.expected.includedPayees.length, targets: fx.expected.includedTargets.length, hazards: fx.expected.hazardPairs.length, high: fx.expected.highHazardPairs.length }));
}
