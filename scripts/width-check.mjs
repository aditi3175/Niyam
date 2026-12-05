#!/usr/bin/env node
/**
 * Width check: every page at 320/375/768/1024/1440 px, document scrollWidth must be ≤ the viewport width, and the
 * header nav must stay on one line. Drives a headless Chrome (or Edge) over the DevTools protocol; no dependencies.
 *
 *   node scripts/width-check.mjs [baseUrl]        default http://localhost:3000; the site must already be running
 *   CHROME=/path/to/chrome node scripts/width-check.mjs
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const args = process.argv.slice(2);
const shotsAt = args.indexOf('--shots');
const SHOTS = shotsAt >= 0 ? args.splice(shotsAt, 2)[1] : null;
const only = args.indexOf('--page');
const ONLY = only >= 0 ? args.splice(only, 2)[1] : null;
const BASE = args[0] ?? 'http://localhost:3000';
const PAGES = ['/', '/how-it-works', '/proof', '/provision', '/provision?example=base-real-lookalike'];
const WIDTHS = [320, 375, 768, 1024, 1440];
const CANDIDATES = [
  process.env.CHROME,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
].filter(Boolean);
const bin = CANDIDATES.find((p) => existsSync(p));
if (!bin) { console.error('No Chrome found: set CHROME=/path/to/chrome'); process.exit(2); }

const profile = mkdtempSync(join(tmpdir(), 'niyam-width-'));
const port = 9300 + Math.floor(Math.random() * 500);
const chrome = spawn(bin, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-first-run', '--disable-gpu', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function target() {
  for (let i = 0; i < 50; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      const page = list.find((t) => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch { /* not up yet */ }
    await sleep(200);
  }
  throw new Error('Chrome did not start');
}

const ws = new WebSocket(await target());
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let id = 0;
const waiting = new Map();
const events = [];
ws.addEventListener('message', (m) => {
  const msg = JSON.parse(m.data);
  if (msg.id && waiting.has(msg.id)) { waiting.get(msg.id)(msg); waiting.delete(msg.id); } else if (msg.method) events.push(msg.method);
});
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const n = ++id;
  waiting.set(n, (msg) => (msg.error ? reject(new Error(`${method}: ${msg.error.message}`)) : resolve(msg.result)));
  ws.send(JSON.stringify({ id: n, method, params }));
});
const evaluate = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result.value;

await send('Page.enable');
await send('Runtime.enable');
let fails = 0;
for (const path of ONLY ? [ONLY] : PAGES) {
  const cells = [];
  for (const w of WIDTHS) {
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: 900, deviceScaleFactor: 1, mobile: w < 768 });
    events.length = 0;
    await send('Page.navigate', { url: BASE + path });
    for (let i = 0; i < 100 && !events.includes('Page.loadEventFired'); i++) await sleep(100);
    await sleep(700); // fonts, hydration
    const r = await evaluate(`(() => {
      const nav = document.querySelector('.site-head nav');
      const links = nav ? [...nav.children] : [];
      const mids = links.map((a) => { const r = a.getBoundingClientRect(); return (r.top + r.bottom) / 2; }).sort((x, y) => x - y);
      const tops = new Set(); let last = -1e9; for (const m of mids) { if (m - last > 12) tops.add(m); last = m; }
      const wide = [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1 && getComputedStyle(e).position !== 'fixed')
        .filter((e) => !e.closest('.table-wrap, .matrix-wrap, pre, [data-scroll-x]'))
        .slice(0, 3).map((e) => e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.split(' ')[0] : ''));
      const wrapped = links.filter((a) => a.getClientRects().length > 1 || a.getBoundingClientRect().height > 2 * parseFloat(getComputedStyle(a).lineHeight || '20')).length;
      return { sw: document.documentElement.scrollWidth, navLines: Math.max(tops.size, wrapped ? 2 : 1), wide };
    })()`);
    if (SHOTS) {
      const h = await evaluate('document.documentElement.scrollHeight');
      const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: w, height: Math.min(h, 12000), scale: 1 } });
      writeFileSync(join(SHOTS, `${path.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '') || 'home'}-${w}.png`), Buffer.from(shot.data, 'base64'));
    }
    const ok = r.sw <= w && r.navLines <= 1;
    if (!ok) fails++;
    cells.push(`${w}:${ok ? 'ok' : `FAIL(sw ${r.sw}${r.navLines > 1 ? `, nav ${r.navLines} lines` : ''}${r.wide.length ? `, ${r.wide.join(' ')}` : ''})`}`);
  }
  console.log(`${path.padEnd(42)} ${cells.join('  ')}`);
}
ws.close();
chrome.kill();
await sleep(300);
try { rmSync(profile, { recursive: true, force: true }); } catch { /* Chrome may still hold a file */ }
console.log(fails ? `\n${fails} failure(s).` : '\nAll widths pass.');
process.exit(fails ? 1 : 0);
