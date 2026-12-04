/**
 * Pre-scanned examples for the scan page's "Try an example" buttons: apps/web/app/examples.json.
 *
 *   pnpm examples           rewrite the file from the recorded fixtures
 *   pnpm examples --check   exit 1 if the committed file differs from what the fixtures produce now
 *
 * Each example is the rulebook @niyam/author computes from a recorded Base mainnet fixture (packages/author/test/
 * fixtures), with `now` pinned to the recording time so the output is deterministic. The page loads these with no
 * API call and labels each "pre-scanned on <date>, Base block <N>". Real recordings only: no synthetic fixture.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { authorRulebook } from '@niyam/author';

const OUT = 'apps/web/app/examples.json';
const EXAMPLES = [
  { fixture: 'base-real-lookalike', label: 'Poisoning case', blurb: 'Genuine payee kept; the planted look-alike is never proposed.' },
  { fixture: 'base-active-trader', label: 'Active trader', blurb: 'Contract targets per function, live token approvals, revokes.' },
  { fixture: 'base-small-payee', label: 'Quiet wallet', blurb: 'One payee, nothing else: the smallest rulebook.' },
];

const out = EXAMPLES.map(({ fixture, label, blurb }) => {
  const j = JSON.parse(readFileSync(`packages/author/test/fixtures/${fixture}.json`, 'utf8'));
  if (j.meta.synthetic) throw new Error(`${fixture} is synthetic: examples must be real recordings.`);
  // generatedAt is pinned to the recording time too, so the file is byte-stable.
  const rulebook = { ...authorRulebook(j.history, { now: Math.floor(Date.parse(j.meta.recordedAt) / 1000) }), generatedAt: j.meta.recordedAt as string };
  return { id: fixture, label, blurb, recordedAt: j.meta.recordedAt as string, tipBlock: j.meta.tipBlock as number, rulebook };
});
const text = JSON.stringify(out) + '\n';

if (process.argv.includes('--check')) {
  const same = readFileSync(OUT, 'utf8').replace(/\r\n/g, '\n') === text; // tolerate a CRLF checkout
  console.log(same ? `${OUT} is current.` : `${OUT} is stale: run \`pnpm examples\`.`);
  process.exit(same ? 0 : 1);
}
writeFileSync(OUT, text);
console.log(`wrote ${OUT}: ${out.map((e) => `${e.id} (block ${e.tipBlock})`).join(', ')}, ${text.length.toLocaleString()} bytes`);
