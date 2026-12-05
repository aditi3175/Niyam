/**
 * /how-it-works: it renders every section, every Basescan tx link on it is a real hash from proof-data, every
 * /proof link points at a step that exists, and its "covers" lines never claim to protect a mainnet wallet.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import HowItWorks, { metadata } from '../app/how-it-works/page';
import { AccountCards } from '../app/account-cards';
import { PROOF } from '../app/proof-data';

const html = renderToStaticMarkup(<HowItWorks />);
const text = (h: string) => h.replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/g, ' ').replace(/\s+/g, ' ');

test('/how-it-works renders its sections, with link-preview metadata', () => {
  for (const id of ['steps', 'accounts', 'keys', 'timelock', 'covers']) assert.match(html, new RegExp(`id="${id}"`), id);
  assert.match(html, /href="\/"[^>]*>Scan an address/);
  assert.match(html, /href="\/proof"[^>]*>See the proof/);
  assert.equal(metadata.title, 'How it works');
  assert.ok(metadata.openGraph?.title && metadata.description);
});

test('every tx link on /how-it-works is a real hash from proof-data', () => {
  const known = new Set<string>();
  for (const g of PROOF.groups) for (const r of g.rows) if (r.link) known.add(r.link);
  for (const c of PROOF.clocks) { known.add(c.requestLink); if (c.approval) known.add(c.approval.link); }
  const links = [...html.matchAll(/href="(https:\/\/sepolia\.basescan\.org\/tx\/[^"]+)"/g)].map((m) => m[1]!);
  assert.ok(links.length >= 12, `expected the proof and clock links, found ${links.length}`);
  for (const l of links) {
    assert.match(l, /\/tx\/0x[0-9a-f]{64}$/, l);
    assert.ok(known.has(l), `${l} is not in proof-data`);
  }
  // the completed clock 1 is the timeline example: its request and approval are both linked
  const c1 = PROOF.clocks.find((c) => c.clock === 1)!;
  assert.ok(links.includes(c1.requestLink) && links.includes(c1.approval!.link));
});

test('every /proof step link on /how-it-works points at a step that exists', () => {
  const ids = new Set(PROOF.groups.flatMap((g) => g.rows.map((r) => r.id)));
  const steps = [...html.matchAll(/href="\/proof#step-([^"]+)"/g)].map((m) => m[1]!);
  assert.ok(steps.length >= 8);
  for (const s of steps) assert.ok(ids.has(s), `step ${s}`);
});

test('scope: ETH enforced, tokens not, and no claim to protect a mainnet wallet', () => {
  const covers = text(html.match(/<section id="covers"[\s\S]*?<\/section>/)![0]);
  assert.match(covers, /ETH payments, enforced on-chain/);
  assert.match(covers, /ERC-20\) payments: not enforced/);
  assert.match(covers, /Base Sepolia \(testnet\)/);
  assert.match(covers, /existing wallet is not protected/);
});

test('Vault vs Spend: one component, benefits and limits', () => {
  const cards = renderToStaticMarkup(<AccountCards />);
  assert.ok(html.includes(cards), '/how-it-works renders the shared component');
  assert.match(text(cards), /no on-chain spending cap: the balance is the limit/);
  assert.match(text(cards), /every payment waits one day/);
});

test('/proof: failed is defined, steps are cards with filters, clocks show their approvals, roles link out', async () => {
  const { default: ProofPage } = await import('../app/proof/page');
  const proof = renderToStaticMarkup(<ProofPage />);
  assert.match(text(proof), /Failed = a test that didn’t behave as designed\. A refused attack counts as a pass\./);
  for (const tab of ['All', 'Allowed', 'Refused', 'Rule changes', 'Recovery', 'Setup']) assert.match(proof, new RegExp(`role="tab"[^>]*>${tab} `), tab);
  assert.ok(!/search/i.test(proof.match(/<div class="step-tabs"[\s\S]*?<\/div>/)![0]), 'no search box');
  const cards = [...proof.matchAll(/<li id="step-([^"]+)" data-proof-row="[^"]+" class="step-card[^"]*">([\s\S]*?)<\/li>/g)];
  assert.equal(cards.length, PROOF.groups.flatMap((g) => g.rows).length, 'every step is a card');
  for (const [, id, body] of cards) {
    const row = PROOF.groups.flatMap((g) => g.rows).find((r) => r.id === id)!;
    const beforeDetails = body!.split('<details>')[0]!;
    if (row.link) assert.ok(beforeDetails.includes(`href="${row.link}"`), `${id}: Basescan link visible, not folded`);
    if (/^reverted/.test(row.actual)) assert.match(text(beforeDetails), /refused · money moved: 0/, `${id}: plain result first`);
  }
  const refusedCount = (proof.match(/role="tab"[^>]*>Refused <span>(\d+)<\/span>/) ?? [])[1];
  assert.equal(Number(refusedCount), (await import('../app/proof-data')).REFUSED_ATTEMPTS);
  const clocks = proof.match(/<section id="clocks"[\s\S]*?<\/section>/)![0];
  for (const c of PROOF.clocks) assert.ok(clocks.includes(`href="${c.approval!.link}"`), `clock ${c.clock} approval link`);
  assert.ok(!/pending|approvable/i.test(text(clocks)), 'no pending wording on the clocks');
  assert.match(clocks, /href="\/how-it-works#timelock"/);
  assert.match(proof, /href="\/how-it-works#keys"/);
  assert.ok(!/The full roles table/.test(proof), 'the roles explanation lives on /how-it-works');
});
