/**
 * The restructured pages: the proof data is generated (never hand-typed), the home strip and /proof render it, the
 * scan result has its summary bar and look-alike cards, addresses are truncated everywhere except the review screen
 * and the look-alike cards, provisioning steps are numbered once, and no page mentions the cut watcher.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { encodeRulebook, reviewBatches } from '@niyam/encoder';
import { RefusedGrid, KeysDiagram, LookalikePayment, LookalikeTrap, refusedGroups, keyAttempts, trapPair } from '../app/home-diagrams';
import ProofPage from '../app/proof/page';
import { PROOF, REFUSED_ATTEMPTS } from '../app/proof-data';
import { RulebookView } from '../app/rulebook-view';
import { ReviewScreen } from '../app/review-screen';
import { ProvisionFlow } from '../app/provision-flow';
import { EXAMPLES } from '../app/scan-data';

const here = dirname(fileURLToPath(import.meta.url));
const ROOT = join(here, '..', '..', '..');
const EXPLORER = 'https://basescan.org';
const FULL = /0x[0-9a-fA-F]{40}(?![0-9a-fA-F])/g;
/** Visible text only: tags and attribute values (href, title) dropped. */
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/g, ' ');

test('proof-data.json is exactly what the committed evidence produces (nothing hand-typed)', () => {
  execFileSync(process.execPath, [join(ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs'), 'scripts/build-proof-data.ts', '--check'], { cwd: ROOT, stdio: 'pipe' });
});

test('the home proof: every number and link from the evidence; the payment pair truncated and highlighted', () => {
  const html = renderToStaticMarkup(<><RefusedGrid /><KeysDiagram /><LookalikePayment /></>);
  const t = text(html);
  // 24 squares, each its own refused transaction, and the heading counts them
  const cells = [...html.matchAll(/<a href="([^"]+)"[^>]*class="cell"/g)].map((m) => m[1]);
  assert.equal(cells.length, REFUSED_ATTEMPTS);
  assert.equal(new Set(cells).size, cells.length, 'one transaction per square');
  assert.ok(cells.every((h) => h!.startsWith(PROOF.run.network.explorer + '/tx/')));
  assert.match(t, new RegExp(`${REFUSED_ATTEMPTS} tried\\.\\s+${REFUSED_ATTEMPTS} refused\\.`));
  assert.deepEqual(refusedGroups().map((g) => g.rows.length), [1, 15, 6, 2]);
  // one key alone: refused (3g, 3h-1..3, 3i-1..2); two keys: the real 2a batch, never the not-run step
  const k = keyAttempts();
  assert.deepEqual(k.alone.map((a) => a.steps.map((s) => s.id)), [['3g'], ['3h-1', '3h-2', '3h-3'], ['3i-1', '3i-2']]);
  assert.equal(k.both?.id, '2a');
  assert.ok(!/3-two-key/.test(html));
  // the payment pair: the proof account's payee and look-alike, steps 3a and 3b
  const row = (id: string) => PROOF.groups.flatMap((g) => g.rows).find((r) => r.id === id)!;
  assert.ok(html.includes(row('3a').link!) && html.includes(row('3b').link!));
  const pair = [...html.matchAll(/<code class="addr-diff" title="(0x[0-9a-fA-F]{40})">([\s\S]*?)<\/code>/g)];
  assert.deepEqual(pair.map((m) => m[1]), [PROOF.proofAccount.payee, PROOF.proofAccount.lookalike], 'payee above look-alike');
  for (const [, a, inner] of pair) {
    assert.equal(inner!.replace(/<[^>]+>/g, ''), `${a!.slice(0, 6)}…${a!.slice(-4)}`, 'truncated');
    assert.deepEqual([...inner!.matchAll(/<span class="differ">([^<]*)<\/span>/g)].map((m) => m[1]), [a!.slice(-1)], 'only the differing last character is dimmed');
  }
  assert.equal(t.match(FULL), null, 'no full address in the proof diagrams');
});

test('the home trap: the real planted pair from the Poisoning-case example, counts from the scan', () => {
  const p = trapPair()!;
  const z = EXAMPLES.find((x) => x.id === 'base-real-lookalike')!.rulebook.hazards.find((h) => h.verdict === 'planted')!;
  assert.deepEqual([p.genuine, p.poison], [z.genuine, z.poison]);
  assert.equal(p.paid, z.signed[z.genuine!]!.payments);
  const t = text(renderToStaticMarkup(<LookalikeTrap />));
  assert.match(t, new RegExp(`${p.paid} payments`));
  assert.match(t, /never paid/);
});

test('/proof lists every group with every row, links and live-clock slots; addresses truncated', () => {
  const html = renderToStaticMarkup(<ProofPage />);
  for (const id of ['allowed', 'refused', 'bypass', 'rules', 'guardian', 'cancel', 'clocks']) assert.match(html, new RegExp(`id="${id}"`), `group ${id}`);
  const rows = PROOF.groups.flatMap((g) => g.rows);
  for (const r of rows) {
    assert.ok(html.includes(`data-proof-row="${r.id}"`), `row ${r.id}`);
    if (r.link) assert.ok(html.includes(`href="${r.link}"`), `row ${r.id} links Basescan`);
  }
  assert.equal(PROOF.groups.find((g) => g.id === 'bypass')!.rows.every((r) => /^reverted/.test(r.actual)), true, 'every bypass reverted');
  assert.equal((html.match(/data-clock=/g) ?? []).length, 2);
  assert.match(text(html), /UTC[\s\S]*IST/);
  assert.equal(PROOF.who.rows.length, 5, 'who-holds-what: five actors, from the README');
  assert.equal(text(html).match(FULL), null, 'no full address on /proof');
});

const poisoning = EXAMPLES.find((x) => x.id === 'base-real-lookalike')!;

test('one नियम wordmark: the home hero holds it, the header keeps the plain name', () => {
  const nav = readFileSync(join(ROOT, 'apps/web/app/nav.tsx'), 'utf8');
  assert.ok(!/[ऀ-ॿ]/.test(nav.replace(/\/\*[\s\S]*?\*\//g, '')), 'no Devanagari in the header');
  const home = readFileSync(join(ROOT, 'apps/web/app/page.tsx'), 'utf8');
  assert.equal(home.split('>नियम<').length - 1, 1, 'the wordmark is rendered once, in the hero');
  assert.ok(!/<h1>Niyam<\/h1>/.test(readFileSync(join(ROOT, 'apps/web/app/page.tsx'), 'utf8')));
});

test('scan result order: summary bar, then look-alike cards, coverage notes last', () => {
  const html = renderToStaticMarkup(<RulebookView rb={poisoning.rulebook} explorer={EXPLORER} />);
  const at = (re: RegExp) => html.search(re);
  assert.ok(at(/class="summary"/) < at(/class="lookalikes"/), 'cards follow the summary');
  assert.ok(at(/class="lookalikes"/) < at(/<h3>Payees<\/h3>/), 'cards come before the rules');
  assert.ok(at(/<h3>Shape<\/h3>/) < at(/aria-label="Coverage"/), 'coverage notes at the bottom');
});

test('scan result: summary bar counts and one look-alike card per pair', () => {
  const rb = poisoning.rulebook;
  const html = renderToStaticMarkup(<RulebookView rb={rb} explorer={EXPLORER} />);
  const bar = html.match(/<ul class="summary"[\s\S]*?<\/ul>/)![0];
  const t = text(bar).replace(/\s+/g, ' ');
  assert.match(t, new RegExp(`${rb.payees.filter((p) => p.included).length} payees proposed`));
  assert.match(t, new RegExp(`${rb.hazards.filter((z) => z.verdict === 'planted').length} planted look-alike`));
  assert.match(t, new RegExp(`${rb.risks.length} risks?`));
  assert.match(t, new RegExp(`blocks 0–${rb.coverage.toBlock.toLocaleString('en-US')}`));
  assert.equal((html.match(/data-lookalike=/g) ?? []).length, rb.hazards.length);
});

test('the planted look-alike card: both full addresses stacked, shared start and end highlighted, sides labelled', () => {
  const z = poisoning.rulebook.hazards.find((h) => h.verdict === 'planted')!;
  const html = renderToStaticMarkup(<RulebookView rb={poisoning.rulebook} explorer={EXPLORER} />);
  const card = html.match(/<article class="lookalike[^"]*" data-lookalike="planted">[\s\S]*?<\/article>/)![0];
  const addrs = [...card.matchAll(/class="addr" title="(0x[0-9a-fA-F]{40})">([\s\S]*?)<\/a>/g)];
  assert.equal(addrs.length, 2);
  assert.equal(addrs[0]![1], z.genuine, 'your payee first');
  assert.equal(addrs[1]![1], z.poison, 'planted look-alike second');
  for (const [, a, inner] of addrs) {
    assert.equal(inner!.replace(/<[^>]+>/g, ''), a, 'the address is shown in full');
    const marks = [...inner!.matchAll(/<mark class="same">([^<]*)<\/mark>/g)].map((m) => m[1]);
    assert.deepEqual(marks, [a!.slice(0, 2 + z.sharedPrefix), a!.slice(42 - z.sharedSuffix)], 'the matching start and end are highlighted');
    assert.match(inner!, new RegExp(`<span class="differ">${a!.slice(2 + z.sharedPrefix, 42 - z.sharedSuffix)}</span>`), 'the differing middle is dimmed');
  }
  assert.match(text(card), /Highlighted: the matching start and end, all most people check\. Dimmed: the middle, where they differ\./);
  const t = text(card).replace(/\s+/g, ' ');
  assert.match(t, /your payee : paid \d+×/);
  assert.match(t, /planted look-alike : you never signed to it/);
  assert.match(card, /href="https:\/\/basescan.org\/tx\/0x/, 'the spoof transaction is linked');
});

test('outside the review screen and the look-alike cards, every address is truncated; rule evidence is collapsed', () => {
  for (const x of EXAMPLES) {
    const html = renderToStaticMarkup(<RulebookView rb={x.rulebook} explorer={EXPLORER} />);
    const outside = html.replace(/<article class="lookalike[\s\S]*?<\/article>/g, '');
    assert.equal(text(outside).match(FULL), null, `${x.id}: no full address outside the look-alike cards`);
    const rules = x.rulebook.payees.length + x.rulebook.targets.length;
    assert.equal((html.match(/<details class="evidence">/g) ?? []).length, rules, `${x.id}: one collapsed evidence block per rule`);
  }
});

test('no rendered page mentions the watcher; the advisory cap says it is not enforced', () => {
  for (const x of EXAMPLES) {
    const html = renderToStaticMarkup(<><RulebookView rb={x.rulebook} explorer={EXPLORER} /><ReviewScreen rb={x.rulebook} explorer={EXPLORER} /></>);
    assert.ok(!/watcher/i.test(text(html)), `${x.id}: no watcher`);
    if (x.rulebook.advisory.some((a) => a.kind === 'cap')) assert.match(text(html), /advisory only, not enforced on-chain/);
  }
  assert.ok(!/watcher/i.test(text(renderToStaticMarkup(<ProofPage />))));
  assert.ok(!/watcher/i.test(readFileSync(join(ROOT, 'apps/web/app/page.tsx'), 'utf8')));
});

test('provisioning steps are numbered once (by the list), with themed buttons', () => {
  const rb = poisoning.rulebook;
  const vault = encodeRulebook(rb, { profile: 'vault', vaultPayees: rb.payees.filter((p) => p.included).slice(0, 1).map((p) => p.id) });
  const spend = encodeRulebook(rb, { profile: 'spend' });
  const html = renderToStaticMarkup(<ProvisionFlow choice={{ vault, spend, vaultReview: reviewBatches(vault, rb), spendReview: reviewBatches(spend, rb), offerable: true }} network="base-sepolia" />);
  assert.match(html, /<ol class="prov-steps">/);
  assert.ok(!/<h4>\s*\d+\.\s/.test(html), 'no hand-written number inside a step heading');
  assert.match(html, /<button type="button" class="primary"[^>]*>Connect wallet<\/button>/);
});
