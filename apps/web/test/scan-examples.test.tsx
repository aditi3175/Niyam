/**
 * The "Try an example" buttons and the live scan's failure messages.
 * Examples must render with no network at all; a failed or slow live scan must end in a plain message that points
 * at the examples: never a blank page, a parse error or a stack trace.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { ScanForm, ScanErrorBox, runScan, EXAMPLES, exampleStamp, TIMEOUT_MESSAGE, EXAMPLES_HINT } from '../app/scan-form';
import { RulebookView } from '../app/rulebook-view';
import { ReviewScreen } from '../app/review-screen';

const here = dirname(fileURLToPath(import.meta.url));
const ROOT = join(here, '..', '..', '..');
const NETS = [{ key: 'base', name: 'Base', explorer: 'https://basescan.org' }];
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/g, ' ');
const FULL_ADDR = /0x[0-9a-fA-F]{40}(?![0-9a-fA-F])/;

/** Any request in this block fails the test. */
function noNetwork<T>(fn: () => T): T {
  const real = globalThis.fetch;
  globalThis.fetch = (() => { throw new Error('network used'); }) as typeof fetch;
  try { return fn(); } finally { globalThis.fetch = real; }
}

test('the example buttons render with no network, with truncated addresses', () => {
  const html = noNetwork(() => renderToStaticMarkup(<ScanForm networks={NETS} />));
  const buttons = [...html.matchAll(/<button[^>]*data-example="([^"]+)"[^>]*>([\s\S]*?)<\/button>/g)];
  assert.ok(buttons.length >= 2 && buttons.length <= 3, `2–3 example buttons (got ${buttons.length})`);
  assert.ok(buttons.some(([, , inner]) => inner!.includes('0x468B…9195')), 'the real poisoning case 0x468B…9195 is offered');
  for (const [, , inner] of buttons) assert.ok(!FULL_ADDR.test(inner!), 'no full address on a button');
});

test('the poisoning example keeps the genuine payee and never proposes the planted look-alike', () => {
  const x = EXAMPLES.find((e) => e.rulebook.subject.toLowerCase() === '0x468ba0f151dedd6b3a4718b57231a8e81e7b9195')!;
  assert.ok(x, 'the 0x468B…9195 example exists');
  const payees = x.rulebook.payees.filter((p) => p.included).map((p) => p.subject.toLowerCase());
  assert.deepEqual(payees, ['0x25b9d186a368db5867c50b56f43b2f08cd3a016d'], 'the genuine payee, and only it');
  const planted = x.rulebook.hazards.filter((h) => h.verdict === 'planted');
  assert.ok(planted.length >= 1, 'a planted pair is reported');
  const proposed = new Set([...x.rulebook.payees, ...x.rulebook.targets].map((r) => r.subject.toLowerCase()));
  for (const h of planted) {
    const sides = [h.a, h.b].map((s) => s.toLowerCase());
    assert.ok(sides.includes(payees[0]!), "the planted pair is against the genuine payee");
    for (const s of sides) if (s !== payees[0]) assert.ok(!proposed.has(s), "the planted look-alike is never proposed");
  }
});

test('each example renders its result block with no network, labelled pre-scanned with date and Base block', () => {
  for (const x of EXAMPLES) {
    assert.match(exampleStamp(x), /^pre-scanned on \d{4}-\d{2}-\d{2}, Base block \d{1,3}(,\d{3})+$/);
    assert.equal(x.rulebook.tipBlock, x.tipBlock, `${x.id}: the stamp's block is the rulebook's block`);
    assert.equal(x.rulebook.network, 'base');
    const html = noNetwork(() => renderToStaticMarkup(<>
      <RulebookView rb={x.rulebook} explorer={NETS[0]!.explorer} />
      <ReviewScreen rb={x.rulebook} explorer={NETS[0]!.explorer} />
    </>));
    const t = text(html);
    for (const bad of ['undefined', 'NaN', '[object Object]']) assert.ok(!t.includes(bad), `${x.id}: no "${bad}"`);
  }
});

test('the committed examples are exactly what the fixtures produce', () => {
  execFileSync(process.execPath, [join(ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs'), 'scripts/build-examples.ts', '--check'], { cwd: ROOT, stdio: 'pipe' });
});

const hang: typeof fetch = (_u, init) => new Promise((_, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))));
const respond = (status: number, body: string, type = 'application/json'): typeof fetch => async () => new Response(body, { status, headers: { 'content-type': type } });

test('a live scan that runs past the client timeout ends in the plain timeout message', async () => {
  const out = await runScan('0x468Ba0F151DEDd6B3A4718B57231A8e81E7b9195', 'base', { fetch: hang, timeoutMs: 30 });
  assert.equal(out.ok, false);
  if (out.ok) return;
  assert.equal(out.error.error, TIMEOUT_MESSAGE);
  assert.equal(out.error.hint, true);
});

test("the platform's HTML 504 (function time limit) becomes the timeout message, not a parse error", async () => {
  const out = await runScan('0x468Ba0F151DEDd6B3A4718B57231A8e81E7b9195', 'base', { fetch: respond(504, '<!doctype html><h1>FUNCTION_INVOCATION_TIMEOUT</h1>', 'text/html') });
  assert.ok(!out.ok && out.error.error === TIMEOUT_MESSAGE);
});

test('server errors, unexpected pages and network failures all end in a plain message with the examples hint', async () => {
  const cases: [string, typeof fetch, RegExp][] = [
    ['route 502', respond(502, JSON.stringify({ error: 'Scan failed: upstream 429' })), /^Scan failed: upstream 429$/],
    ['route 504 json', respond(504, JSON.stringify({ error: TIMEOUT_MESSAGE, timeout: true })), /took too long/],
    ['html 500', respond(500, '<html>Internal Server Error</html>', 'text/html'), /^The scan service returned an error\. Try again, or open a pre-scanned example\.$/],
    ['network', async () => { throw new TypeError('Failed to fetch\n    at stack line'); }, /^Could not reach the scan service\. Check your connection, then try again\.$/],
  ];
  for (const [name, f, want] of cases) {
    const out = await runScan('0x468Ba0F151DEDd6B3A4718B57231A8e81E7b9195', 'base', { fetch: f });
    assert.ok(!out.ok, name);
    if (out.ok) continue;
    assert.match(out.error.error, want, name);
    const t = text(renderToStaticMarkup(<ScanErrorBox error={out.error} />));
    assert.ok(t.includes(EXAMPLES_HINT), `${name}: suggests the examples`);
    assert.ok(!/\bat\s+\S+\s*\(|stack|<html|SyntaxError|Unexpected token/i.test(t), `${name}: no stack trace or raw page`);
  }
});
