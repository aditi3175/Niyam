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
import { ProvenStrip } from '../app/proven-strip';
import ProofPage from '../app/proof/page';
import { PROOF, REFUSED_ATTEMPTS } from '../app/proof-data';
import { RulebookView } from '../app/rulebook-view';
import { ReviewScreen } from '../app/review-screen';
import { ProvisionFlow } from '../app/provision-flow';
import { EXAMPLES } from '../app/scan-form';
import { appsLine } from '../app/counts';

const here = dirname(fileURLToPath(import.meta.url));
const ROOT = join(here, '..', '..', '..');
const EXPLORER = 'https://basescan.org';
const FULL = /0x[0-9a-fA-F]{40}(?![0-9a-fA-F])/g;
/** Visible text only: tags and attribute values (href, title) dropped. */
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/g, ' ');

test('proof-data.json is exactly what the committed evidence produces (nothing hand-typed)', () => {
  execFileSync(process.execPath, [join(ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs'), 'scripts/build-proof-data.ts', '--check'], { cwd: ROOT, stdio: 'pipe' });
});

test('the home strip is three connected tiles from the evidence: paid, refused, locked; no error codes', () => {
  const html = renderToStaticMarkup(<ProvenStrip />);
  assert.equal((html.match(/data-proven=/g) ?? []).length, 3);
  assert.ok(html.includes(PROOF.hero.allowed.link) && html.includes(PROOF.hero.refused.link), 'links come from the evidence');
  const t = text(html);
  for (const w of ['PAID', 'REFUSED', 'LOCKED']) assert.match(t, new RegExp(w));
  const n = PROOF.hero.rules.result.match(/(\d+) of (\d+)/)!;
  assert.ok(t.includes(`(${n[1]} of ${n[2]} refused)`), 'the one-key count comes from the evidence');
  assert.match(html, /href="\/proof#keys"/);
  assert.ok(t.includes('Every step →'));
  assert.doesNotMatch(t, /TargetNotWhitelisted|record COMPLETED|NoPermission/, 'no error codes or record lines on home');
  const pair = [...html.matchAll(/<code class="pv-addr" title="(0x[0-9a-fA-F]{40})">([\s\S]*?)<\/code>/g)];
  assert.deepEqual(pair.map((m) => m[1]), [PROOF.proofAccount.payee, PROOF.proofAccount.lookalike]);
  for (const [, a, inner] of pair) {
    assert.equal(inner!.replace(/<[^>]+>/g, ''), `${a!.slice(0, 6)}…${a!.slice(-4)}`, 'truncated');
    assert.deepEqual([...inner!.matchAll(/<mark class="pv-diff">([^<]*)<\/mark>/g)].map((m) => m[1]), [a!.slice(-1)], 'only the differing character is marked');
  }
  assert.equal(t.match(FULL), null, 'no full address on the strip');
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

test('one large नियम: the sidebar holds it (lang="sa"), inside the one home link; the hero does not repeat it', () => {
  const nav = readFileSync(join(ROOT, 'apps/web/app/nav.tsx'), 'utf8');
  assert.equal(nav.split('>नियम<').length - 1, 1, 'rendered once');
  assert.match(nav, /<span className="shell-side-big" lang="sa">नियम<\/span>/, 'the large word, marked as Sanskrit');
  const form = readFileSync(join(ROOT, 'apps/web/app/scan-form.tsx'), 'utf8');
  assert.ok(!/>नियम</.test(form), 'no second wordmark in the hero');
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

test('home and /provision count apps the same way, from the scan', () => {
  for (const { rulebook: ex } of EXAMPLES) {
    const proposed = ex.targets.filter((t) => t.included).length;
    const once = ex.targets.filter((t) => t.evidence.occurrences === 1).length;
    assert.equal(proposed + once, ex.targets.length, 'every app is either proposed or called once');
    assert.match(appsLine(ex), new RegExp(`^${proposed} apps?`));
  }
});

test('home stats render their final numbers at once (no count-up), and the account is named on Base Sepolia', () => {
  const src = (f: string) => readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'app', f), 'utf8');
  assert.doesNotMatch(src('motion.tsx') + src('page.tsx'), /CountUp/);
  assert.match(src('page.tsx'), /Bloxchain<\/a> account on Base Sepolia\./);
  assert.match(src('opengraph-image.tsx'), /guard on Base Sepolia/);
  assert.match(src('layout.tsx'), /Niyam — pay only who you’ve paid before/);
});

test('/proof steps: summary chips add up to the header, groups start closed, every step and anchor kept', () => {
  const html = renderToStaticMarkup(<ProofPage />);
  const groups = [...html.matchAll(/<details([^>]*) id="([a-z]+)" class="step-group"/g)];
  assert.deepEqual(groups.map((m) => m[2]), PROOF.groups.map((g) => g.id), 'one group each, in order');
  for (const [, attrs, id] of groups) assert.ok(!/\bopen\b/.test(attrs!), `${id} starts closed`);
  const chips = [...html.matchAll(/<li class="is-(bad|ok|info)"><a href="#([a-z]+)"><b>(\d+)<\/b>/g)];
  const sum = (tone?: string) => chips.filter((c) => !tone || c[1] === tone).reduce((n, c) => n + Number(c[3]), 0);
  const rows = PROOF.groups.flatMap((g) => g.rows);
  assert.equal(sum(), rows.length, 'chips cover every row');
  const proofRun = PROOF.runs.find((r) => r.id === 'proof')!;
  assert.equal(sum('bad'), REFUSED_ATTEMPTS, 'refused chips add up to the proof run’s refusals');
  assert.equal(REFUSED_ATTEMPTS, proofRun.refused);
  assert.equal(rows.filter((r) => r.source.startsWith('proof-')).length, proofRun.steps, 'the proof-run rows are that run’s steps');
  assert.ok(text(html).includes(`${PROOF.totals.steps} steps on-chain`), 'the headline counts every run');
  for (const r of rows) assert.ok(html.includes(`id="step-${r.id}"`), `anchor step-${r.id}`);
  assert.match(text(html), /Refused: not on the rulebook/);
  const row3b = html.match(/<li id="step-3b"[\s\S]*?<\/li>/)![0];
  const visible = row3b.replace(/<details class="sr-more">[\s\S]*<\/details>/, '');
  assert.doesNotMatch(visible, /TargetNotWhitelisted|basescan/, 'the code and tx sit inside Details');
  assert.match(row3b, /<details class="sr-more">[\s\S]*TargetNotWhitelisted[\s\S]*basescan/);
  for (const id of ['keys', 'steps', 'clocks']) assert.match(html, new RegExp(`id="${id}"`));
});

test('/proof safes: captions in HTML above each safe, each key alone refused with its step ids, no relayer', () => {
  const html = renderToStaticMarkup(<ProofPage />);
  const keys = html.match(/<figure class="keys"[\s\S]*?<\/figure>/)![0];
  assert.doesNotMatch(keys, /<text/, 'no SVG text in the safes');
  const flat = keys.replace(/<[^>]+>/g, '');
  assert.ok(flat.includes('✕ Owner alone · refused (3g)'));
  assert.ok(flat.includes('✓ Owner + broadcaster · opens after one day'));
  assert.doesNotMatch(text(keys), /relayer|OWNER Owner/i);
  assert.equal((keys.match(/class="safe-col (vault|spend)" role="img" aria-label="[^"]+"/g) ?? []).length, 2);
});
