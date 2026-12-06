/**
 * The sidebar shell: its classes are its own (no global class reused inside page content), the home stats read from
 * proof-data with the same wording as /proof, and the 404 has its own title.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { basename, dirname, join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import Home from '../app/page';
import { metadata as notFoundMeta } from '../app/not-found';
import { PROOF, RUNS_LINE } from '../app/proof-data';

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

test('home stats and the /proof headline: totals across every recorded run, and the runs named', async () => {
  // the totals are the sums of the recorded runs, and each run's own counts come from its evidence file
  assert.ok(PROOF.runs.length >= 2, 'the proof run and the agent proof');
  const sum = (k: 'steps' | 'failed' | 'refused') => PROOF.runs.reduce((n, r) => n + r[k], 0);
  assert.deepEqual(PROOF.totals, { runs: PROOF.runs.length, steps: sum('steps'), failed: sum('failed'), refused: sum('refused') });
  const root = join(APP, '..', '..', '..');
  for (const r of PROOF.runs) {
    const ev = JSON.parse(readFileSync(join(root, 'docs', 'onchain', r.file), 'utf8'));
    assert.equal(r.steps, ev.steps.length, `${r.id}: steps`);
    assert.equal(r.failed, ev.steps.filter((s: { verdict: string }) => s.verdict === 'FAIL').length, `${r.id}: failed`);
  }
  const html = renderToStaticMarkup(<Home />);
  assert.match(html, /attempts refused/);
  assert.ok(!/attacks refused/.test(html));
  for (const n of [PROOF.totals.steps, PROOF.totals.failed, PROOF.totals.refused]) assert.ok(html.includes(`>${n}<`), `stat ${n}`);
  const t = text(html);
  assert.ok(t.includes(`Across ${PROOF.totals.runs} on-chain runs on Base Sepolia: ${RUNS_LINE}.`), 'home names the runs');
  for (const r of PROOF.runs) assert.ok(RUNS_LINE.includes(`${r.name} (${r.at.slice(0, 10)})`));
  const { default: ProofPage } = await import('../app/proof/page');
  const p = text(renderToStaticMarkup(<ProofPage />));
  assert.ok(p.includes(`${PROOF.totals.steps} steps on-chain. ${PROOF.totals.failed} failed.`));
  assert.ok(p.includes(`${PROOF.totals.refused} attempts refused by the account itself, across ${PROOF.totals.runs} runs: ${RUNS_LINE}.`), '/proof names both runs');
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
    'no wallet · read-only', 'your wallet · Base Sepolia', 'owner signs · broadcaster submits', 'Niyam holds no key at any step.', 'Niyam proposes the rules (no key) · you sign · a separate key submits · the contract refuses the rest.', 'can request, can’t pay', 'ETH only — ERC-20 isn’t enforced, it’s shown as a risk. Scans read Base mainnet; enforcement is on Base Sepolia.']) assert.ok(t.includes(s), s);
  assert.match(html, /href="\/proof#3b"/, 'the refused row links its proof step');
  assert.match(html, />Scan an address</);
  assert.match(html, />See the proof</);
  assert.ok(!/relayer/i.test(t));
});

/**
 * One meaning for "agent": the user's own requester agent ("your agent", ENFORCEMENT_FINDINGS §10). Niyam is Niyam,
 * never "the agent"; the broadcaster is never an agent.
 */
const NIYAM_AS_AGENT = /Niyam(?:['’]s)? (?:is )?(?:an? )?(?:authoring )?agent|authoring agent|the agent proposes|payment agent|two agents/i;
test('framing: "agent" only ever means your agent; Niyam and the broadcaster are never called agents', async () => {
  const { default: HowItWorks } = await import('../app/how-it-works/page');
  const text = (h: string) => h.replace(/<[^>]+>/g, ' ').replace(/&rsquo;/g, '’').replace(/\s+/g, ' ');
  const root = join(APP, '..', '..', '..');
  const pages = { home: text(renderToStaticMarkup(<Home />)), 'how-it-works': text(renderToStaticMarkup(<HowItWorks />)) };
  for (const [name, t] of Object.entries(pages)) {
    assert.doesNotMatch(t, NIYAM_AS_AGENT, name);
    for (const m of t.matchAll(/\bagents?\b/gi)) assert.match(t.slice(Math.max(0, m.index! - 5), m.index), /your $/i, `${name}: "${t.slice(m.index! - 30, m.index! + 20)}"`);
  }
  for (const f of ['README.md', 'docs/VIDEO_SCRIPT.md']) assert.doesNotMatch(readFileSync(join(root, f), 'utf8').replace(/\s+/g, ' '), NIYAM_AS_AGENT, f);
});

test('/proof: "Your agent can ask. Only you can pay." — every item from proof-data, each with its Basescan link', async () => {
  const { default: ProofPage } = await import('../app/proof/page');
  const html = renderToStaticMarkup(<ProofPage />);
  const sec = html.match(/<section id="agent"[\s\S]*?<\/section>/)?.[0] ?? '';
  assert.match(sec, /Your agent can ask\. Only you can pay\./);
  const items = sec.match(/<li id="agent-[^"]+" class="ag is-(ok|refused)"/g) ?? [];
  assert.deepEqual(items.map((i) => i.match(/agent-([^"]+)/)![1]), ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7-cancel', 'A9']);
  assert.equal((sec.match(/class="ag is-refused"/g) ?? []).length, 6, 'look-alike, approve, cancel, change rules, send ETH, after removal');
  for (const r of PROOF.agent.rows.filter((x) => ['A2', 'A3', 'A4', 'A5', 'A6', 'A9'].includes(x.id))) assert.match(r.actual, /^reverted: (TargetNotWhitelisted|NoPermission)\(/, r.id);
  assert.ok(sec.includes(`href="${PROOF.agent.rows.find((r) => r.id === 'A1')!.link}"`), 'A1 links its request');
  assert.match(sec, /releases \d{4}-\d{2}-\d{2} \d{2}:\d{2} IST/);
  assert.match(sec, /<li id="agent-A9"[\s\S]*?Refused: no longer holds the role/, 'A9: the agent holds no role at that point');
  assert.ok(sec.includes('Removing your agent stops new requests. Requests already waiting stay until you approve or cancel them.'));
  assert.ok(PROOF.agent.clock.releaseTime > 0 && PROOF.agent.setup.every((r) => r.ok) && PROOF.agent.rows.every((r) => r.ok));
});

test('each sub-page shares its own title and description, with the site preview image', async () => {
  for (const m of [await import('../app/how-it-works/page'), await import('../app/proof/page'), await import('../app/provision/page')]) {
    const md = m.metadata as any;
    assert.equal(md.openGraph.title, `${md.title} · Niyam`);
    assert.equal(md.openGraph.description, md.description);
    assert.equal(md.twitter.title, md.openGraph.title);
    assert.equal(md.openGraph.images[0].url, '/opengraph-image');
  }
});

test('/proof: clock links and gate labels in plain words; error names only in the tooltip', async () => {
  const { default: ProofPage } = await import('../app/proof/page');
  const html = renderToStaticMarkup(<ProofPage />);
  assert.match(html, />approved by the owner ↗</);
  assert.match(html, />recovery completed by the guardian ↗</);
  assert.doesNotMatch(html, /COMPLETED by (OWNER|GUARDIAN)/);
  const list = html.match(/<ul class="fort-list">[\s\S]*?<\/ul>/)![0];
  assert.doesNotMatch(list.replace(/title="[^"]*"/g, ''), /NoPermission|TargetNotWhitelisted|SignerNotAuthorized/);
  assert.match(list, /title="Reverted with [^"]*NoPermission/);
  for (const t of ['(g, h, i)', 'RECOVERY_ROLE', 'Cancel beat']) assert.ok(!html.includes(t), t);
});

test('README "At a glance" row matches the totals the site shows (proof-data) and the survey', () => {
  const root = join(APP, '..', '..', '..');
  const md = readFileSync(join(root, 'README.md'), 'utf8').replace(/\r\n/g, '\n');
  const sec = md.split('\n## At a glance\n')[1]!.split('\n## ')[0]!;
  const row = sec.split('\n').filter((l) => l.startsWith('|'))[2]!;
  const cells = row.slice(1, -1).split('|').map((c) => c.replace(/\*/g, '').trim());
  const { totals, survey } = PROOF;
  assert.deepEqual(cells, [String(totals.steps), String(totals.failed), String(totals.refused), String(totals.runs), '0', `${survey.withLookalikePair} of ${survey.subjects}`]);
  for (const img of ['docs/img/home.png', 'docs/img/provision-check.png']) assert.ok(md.includes(`src="${img}"`) && existsSync(join(root, img)), img);
});
