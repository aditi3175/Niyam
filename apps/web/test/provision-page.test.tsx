import { appsLine } from '../app/counts';
/**
 * /provision: a start card with no scan; with one, a one-line strip and a three-step stepper. The home result
 * (diagram, payments chart, look-alike comparison) is never rendered here, and every decoded batch line is still
 * on the page, folded under "Show exactly what the owner signs".
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import ProvisionPage from '../app/provision/page';
import { EXAMPLES } from '../app/scan-form';

const render = async (q: { example?: string }) => renderToStaticMarkup(await ProvisionPage({ searchParams: Promise.resolve(q) }));
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/g, ' ').replace(/\s+/g, ' ');

test('no scan: the start card and the three-step flowchart, muted, nothing else', async () => {
  const html = await render({});
  assert.match(html, /class="start-card"/);
  assert.match(html, /Start from a scan/);
  assert.match(html, /<input id="address"/);
  assert.equal((html.match(/data-example=/g) ?? []).length, EXAMPLES.length, 'the example links');
  assert.equal((html.match(/<li class="pc is-later"/g) ?? []).length, 3, 'the flowchart, every step still to come');
  assert.ok(!/<ol class="pstep-outline"/.test(html), 'no numbered text list');
  assert.ok(!/data-pstep=/.test(html), 'no stepper before a scan');
  assert.ok(!/How it works/.test(text(html)), 'no "How it works" on this page');
  assert.ok(!/Already deployed for the proof/.test(text(html)), 'the proof accounts live on /proof, not here');
  assert.match(text(html), /Optional: the proof already shows it working on Base Sepolia\./);
});

for (const x of EXAMPLES) {
  test(`${x.id}: strip and stepper; no result diagram or comparison; batches folded with full addresses`, async () => {
    const rb = x.rulebook;
    const html = await render({ example: x.id });
    for (const bad of ['data-answer', 'class="rbd', 'data-lookalike', 'class="pchart', 'class="result"']) assert.ok(!html.includes(bad), `${x.id}: no ${bad}`);
    // flowchart: Review is the current step and nothing is done before the owner has reviewed
    assert.deepEqual([...html.matchAll(/<li class="pc is-(\w+)"/g)].map((m) => m[1]), ['current', 'later', 'later']);
    assert.ok(!/is-done|>done</.test(html), 'no "done" before review');
    assert.match(html, /<li class="pstep is-current" data-pstep="1"><details open="">/, 'only the current step is open');
    assert.match(html, />Looks right</);
    const strip = text(html.match(/<div class="prov-strip"[\s\S]*?<\/div>/)![0]);
    const n = (k: number, one: string) => `${k} ${k === 1 ? one : `${one}s`}`;
    assert.match(strip, new RegExp(`${n(rb.payees.filter((p) => p.included).length, 'payee')} · ${appsLine(rb)} · ${n(rb.hazards.filter((z) => z.verdict === 'planted').length, 'look-alike')} refused`));
    assert.match(strip, /See the full result →/);
    assert.ok(html.includes(`href="/?example=${x.id}"`), 'links the home result');
    assert.match(html, /data-pstep="1"/);
    const signs = html.match(/<details class="signs"[\s\S]*?<\/details>/g) ?? [];
    assert.equal(signs.length, 2, 'one fold per account');
    assert.ok(signs.every((d) => /Show exactly what the owner signs/.test(d)));
    assert.ok(signs.some((d) => d.includes('data-review-item')), 'decoded lines are inside the folds');
    assert.ok(!/<code class="full-addr">[^<]*…/.test(html), 'full addresses in the review, never shortened');
    for (const z of rb.hazards.filter((h) => h.verdict === 'planted' && h.poison)) {
      assert.match(text(html), new RegExp(`Look-alike ${z.poison!.slice(0, 6)}…${z.poison!.slice(-4)} — refused, not in any batch`), `${x.id}: the planted look-alike, one line`);
    }
    if (rb.targets.length) assert.ok(text(html).includes(`Apps (optional) · ${appsLine(rb)}`), 'apps folded, counted like home');
    assert.ok(!/<details[^>]*class="apps-fold"[^>]*open/.test(html), 'apps start folded');
  });
}

test('/provision: a wallet-free "Check an account already provisioned" box, prefilled with the browser-wallet run', async () => {
  const { PROOF } = await import('../app/proof-data');
  const { CheckAccounts, verdictLines } = await import('../app/check-account');
  const run = PROOF.browserRun!;
  const html = renderToStaticMarkup(<CheckAccounts />);
  assert.match(html, /Check an account already provisioned/);
  assert.match(html, /No wallet\./);
  assert.ok(html.includes(`value="${run.vault.address}"`) && html.includes(`value="${run.spend.address}"`), 'prefilled from proof-data');
  assert.ok(text(html).includes(`our run on ${run.at.slice(0, 10)} →`));
  assert.ok(html.includes(`href="${run.vault.link}"`) && html.includes(`href="${run.spend.link}"`), 'Basescan links');
  assert.ok(!/Connect wallet/.test(html), 'no wallet anywhere in the box');
  const base = { account: run.vault.address, official: true, owner: run.owner, broadcasters: ['0x36dcED39A3344c3f72b0ea580cFB6c0b41858c13'], recovery: '0x76F3B83F2a6B14864A34BD630D08713fa3d70090', timeLockPeriodSec: 86_400n, payees: run.payees, forbidden: [] as string[], protected: true };
  const ok = verdictLines(base);
  assert.ok(ok.ok);
  assert.ok(ok.lines.includes('No role holds native transfer, transfer, transferFrom or approve.'));
  assert.ok(ok.lines.some((l) => l.startsWith('Time lock: 1 day.')));
  const bad = verdictLines({ ...base, forbidden: ['approve(address,uint256)'], protected: false });
  assert.ok(!bad.ok && bad.lines.some((l) => /A role holds approve/.test(l)));
  assert.ok(verdictLines({ ...base, official: false, protected: false }).lines[0]!.startsWith('Not minted by the official'));
});
