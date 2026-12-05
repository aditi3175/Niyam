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

test('How it works: six diagrams, each one image with a label and a caption; the guard diagram lives here, not on home', async () => {
  const { default: HowItWorks } = await import('../app/how-it-works/page');
  const html = renderToStaticMarkup(<HowItWorks />);
  const figs = html.match(/data-hiw="[a-z]+"/g) ?? [];
  assert.deepEqual(figs.map((f) => f.slice(10, -1)), ['read', 'propose', 'enforce', 'accounts', 'keys', 'covers']);
  assert.equal((html.match(/<div class="hiw-draw" role="img" aria-label="[^"]+"/g) ?? []).length, 5, 'five HTML drawings with a label');
  assert.match(html, /class="guard"[\s\S]*role="img"/, 'the guard SVG is an image');
  assert.equal((html.match(/<figcaption>/g) ?? []).length, 6, 'a caption each');
  assert.match(html, /not time-locked/);
  assert.match(html, /href="\/proof#step-[\w-]+"/, 'the enforce caption links the proof step');
  assert.match(html, />Scan an address</);
  assert.match(html, />See the proof</);
  assert.ok(!/class="guard"/.test(renderToStaticMarkup(<Home />)), 'not on the home page');
});
