/**
 * The sidebar shell: its classes are its own (no global class reused inside page content), the home stats read from
 * proof-data with the same wording as /proof, and the 404 has its own title.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { basename, dirname, join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import Home from '../app/page';
import { metadata as notFoundMeta } from '../app/not-found';
import { PROOF, REFUSED_ATTEMPTS } from '../app/proof-data';

const APP = join(dirname(fileURLToPath(import.meta.url)), '..', 'app');
const tsx = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? tsx(p) : p.endsWith('.tsx') ? [p] : []; });
const classesIn = (src: string) => [...src.matchAll(/className=["{`']([^"}`']+)/g)].flatMap((m) => m[1]!.split(/\s+/)).filter(Boolean);

test('shell classes are prefixed and used only by the shell', () => {
  const nav = readFileSync(join(APP, 'nav.tsx'), 'utf8');
  for (const c of classesIn(nav)) assert.match(c, /^shell-side/, `nav class ${c}`);
  for (const f of tsx(APP).filter((p) => !['nav.tsx', 'layout.tsx'].includes(basename(p)))) {
    for (const c of classesIn(readFileSync(f, 'utf8'))) assert.ok(!/^shell-(side|root|content|skip)/.test(c), `${f} uses shell class ${c}`);
  }
  const css = readFileSync(join(APP, 'globals.css'), 'utf8');
  const shellCss = css.slice(css.indexOf('The Sanskrit sidebar shell'));
  // the shell section styles no bare, unprefixed class that page content also uses (e.g. the look-alike card's .side)
  assert.ok(!/(^|[\s,}])\.(side|shell|content|skip)(?![\w-])/m.test(shellCss), 'no unprefixed shell selector');
});

test('home stats come from proof-data and say "attempts refused", like /proof', () => {
  const html = renderToStaticMarkup(<Home />);
  assert.match(html, /attempts refused/);
  assert.ok(!/attacks refused/.test(html));
  for (const n of [PROOF.run.steps, PROOF.run.failed, REFUSED_ATTEMPTS]) assert.ok(html.includes(`>${n}<`), `stat ${n}`);
});

test('the 404 page is titled "Not found" (rendered as "Not found · Niyam" by the layout template)', () => {
  assert.equal(notFoundMeta.title, 'Not found');
});

test('sidebar: no Scan link; one home link holds the wordmark and the large नियम', async () => {
  const { Sidebar } = await import('../app/nav');
  const html = renderToStaticMarkup(<Sidebar />);
  const nav = html.match(/<nav[\s\S]*?<\/nav>/)![0];
  assert.deepEqual([...nav.matchAll(/<a [^>]*>([^<]*)<\/a>/g)].map((m) => m[1]), ['How it works', 'Proof', 'Provision', 'GitHub ↗']);
  assert.ok(!/>Scan</.test(html), 'no Scan item');
  const home = html.match(/<a [^>]*href="\/"[^>]*>[\s\S]*?<\/a>/g) ?? [];
  assert.equal(home.length, 1, 'one link home');
  assert.match(home[0]!, /aria-label="Niyam home"/);
  assert.match(home[0]!, />niyam</);
  assert.match(home[0]!, /lang="sa">नियम</);
});

const text = (h: string) => h.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ');

test('How it works: three diagrams, each one labelled image; नियम is HTML text; scope line and buttons', async () => {
  const { default: HowItWorks } = await import('../app/how-it-works/page');
  const html = renderToStaticMarkup(<HowItWorks />);
  assert.deepEqual((html.match(/data-hiw="[a-z]+"/g) ?? []).map((f) => f.slice(10, -1)), ['history', 'keeps', 'steps']);
  assert.equal((html.match(/<figure/g) ?? []).length, 3, 'three figures');
  assert.equal((html.match(/<div class="hiw-draw" role="img" aria-label="[^"]+"/g) ?? []).length, 3);
  assert.ok(!/<text[^>]*>[^<]*नियम/.test(html), 'no Devanagari in SVG text');
  assert.match(html, /<span lang="sa">नियम<\/span>/);
  const t = text(html);
  for (const s of ['in your rulebook', 'never proposed', 'only if you tick them', 'Read-only: no wallet, no signing.',
    'refused even with the owner’s signature', 'waits one day', 'no wait', 'owner + broadcaster, not time-locked', 'no key',
    'no wallet · read-only', 'your wallet · Base Sepolia', 'owner signs · broadcaster submits', 'Niyam holds no key at any step.', 'The agent proposes (no key) · you sign · a separate key submits · the contract refuses the rest.', 'ETH only — ERC-20 isn’t enforced, it’s shown as a risk. Scans read Base mainnet; enforcement is on Base Sepolia.']) assert.ok(t.includes(s), s);
  assert.doesNotMatch(t, /payment agent|two agents/i, 'the broadcaster is never called an agent');
  assert.match(html, /href="\/proof#3b"/, 'the refused row links its proof step');
  assert.match(html, />Scan an address</);
  assert.match(html, />See the proof</);
  assert.ok(!/relayer/i.test(t));
});
