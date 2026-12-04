/**
 * The scan page as a judge sees it in this submission: no ANTHROPIC_API_KEY, rulebook computed deterministically.
 * Renders the result block (rulebook + review + provisioning) from each recorded fixture and checks it is complete.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { authorRulebook, TEMPLATE_NOTE, type Rulebook } from '@niyam/author';
import { encodeRulebook, reviewBatches } from '@niyam/encoder';
import { RulebookView } from '../app/rulebook-view';
import { ReviewScreen } from '../app/review-screen';
import { ProvisionFlow } from '../app/provision-flow';

delete process.env.ANTHROPIC_API_KEY;
delete process.env.ANTHROPIC_AUTH_TOKEN;
const here = dirname(fileURLToPath(import.meta.url));
const FIX = join(here, '..', '..', '..', 'packages', 'author', 'test', 'fixtures');
const EXPLORER = 'https://basescan.org';
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/g, ' ');

for (const f of readdirSync(FIX).filter((x) => x.endsWith('.json'))) {
  test(`${f}: the scan result renders complete with no model key`, () => {
    const rb = authorRulebook(JSON.parse(readFileSync(join(FIX, f), 'utf8')).history) as Rulebook;
    // What /api/scan returns: JSON, so nothing survives that JSON cannot carry.
    const json = JSON.stringify(rb);
    assert.ok(!/undefined|NaN/.test(json), 'no undefined or NaN in the response');
    const wire = JSON.parse(json) as Rulebook;
    assert.equal(wire.model.used, false);
    assert.equal(wire.model.note, TEMPLATE_NOTE);
    for (const r of [...wire.payees, ...wire.targets, ...wire.advisory, ...wire.revokes]) {
      assert.equal(r.rationaleSource, 'template', r.id);
      assert.ok(r.rationale.trim().length > 10, `${r.id}: rationale present`);
    }
    const vault = encodeRulebook(wire, { profile: 'vault', vaultPayees: wire.payees.filter((p) => p.included).slice(0, 1).map((p) => p.id) });
    const spend = encodeRulebook(wire, { profile: 'spend' });
    const choice = { vault, spend, vaultReview: reviewBatches(vault, wire), spendReview: reviewBatches(spend, wire), offerable: true };
    const html = renderToStaticMarkup(<>
      <RulebookView rb={wire} explorer={EXPLORER} />
      <ReviewScreen rb={wire} explorer={EXPLORER} />
      <ProvisionFlow choice={choice} network="base-sepolia" />
    </>);
    const t = text(html);
    for (const bad of ['undefined', 'NaN', '[object Object]', 'null']) assert.ok(!t.includes(bad), `no "${bad}" on the page`);
    assert.equal(t.split(TEMPLATE_NOTE).length - 1, 1, 'the template note is shown exactly once');
    assert.ok(!/>model</.test(html), 'no model tag');
    assert.ok(!/<td>\s*<\/td>|<code>\s*<\/code>|<strong>\s*<\/strong>/.test(html), 'no empty cell, code or strong element');
    assert.ok(!/href="[^"]*(undefined|null)[^"]*"/.test(html), 'no broken link');
    assert.match(html, /Base Sepolia/, 'the provisioning flow names its network');
  });
}
