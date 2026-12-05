/**
 * Scan error and empty states: each failure ends in one plain line and a way out (retry, or an example), and the
 * result's group names are the categories the author really produces.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Rulebook } from '@niyam/author';
import { ScanErrorBox, errorKind, EXAMPLES, EXAMPLES_HINT, TIMEOUT_MESSAGE, type ScanError } from '../app/scan-form';
import { ResultSummary } from '../app/result-summary';
import { RulebookView } from '../app/rulebook-view';

const text = (h: string) => h.replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/g, ' ').replace(/\s+/g, ' ');
const retry = () => {};

const CASES: [kind: string, ScanError, title: RegExp, canRetry: boolean][] = [
  ['invalid-address', { error: 'Enter a 0x-prefixed, 40-hex-character address.' }, /isn’t a wallet address/, false],
  ['network', { error: 'Unknown network polygon.', hint: false }, /Unsupported network/, false],
  ['too-large', { error: 'History too large to read within the time limit.', coverageError: true, tooLarge: { estimatedCalls: 9000 }, hint: true }, /Too much history to scan live/, false],
  ['coverage', { error: 'transfers: gap', coverageError: true, gaps: [{ source: 'transfers', fromBlock: 1, toBlock: 2, reason: 'rate limited' }], hint: true }, /couldn’t be read in full/, true],
  ['timeout', { error: TIMEOUT_MESSAGE, hint: true }, /took too long/, true],
  ['provider', { error: 'Scan failed: the history provider could not be read. Try again, or open one of the examples.', hint: true }, /Couldn’t read the history right now/, true],
  ['provider', { error: 'Could not reach the scan service.', hint: true }, /Couldn’t read the history right now/, true],
  ['offline', { error: 'The live scan is not configured on this server (ALCHEMY_API_KEY is missing).', hint: true }, /Live scanning is off/, false],
];

test('every scan failure: one plain line, the examples, and Try again only where a retry can help', () => {
  for (const [kind, e, title, canRetry] of CASES) {
    assert.equal(errorKind(e).kind, kind, e.error);
    const h = renderToStaticMarkup(<ScanErrorBox error={e} onRetry={retry} />);
    assert.match(text(h), title, kind);
    assert.ok(text(h).includes(EXAMPLES_HINT), `${kind}: offers the examples`);
    assert.equal(/Try again/.test(h), canRetry, `${kind}: retry button`);
  }
});

const base = EXAMPLES[0]!.rulebook as Rulebook;
const withRisks = (EXAMPLES.map((x) => x.rulebook as Rulebook).find((r) => r.risks.length) ?? base);

test('empty state: no transaction history', () => {
  const rb: Rulebook = { ...base, payees: [], targets: [], risks: [], hazards: [], blocked: [], counterparties: [], stats: { paidOnce: 0, transfers: 0, calls: 0, approvals: 0 } };
  const h = renderToStaticMarkup(<ResultSummary rb={rb} explorer="https://basescan.org" />);
  assert.match(h, /data-empty="no-history"/);
  assert.match(text(h), /No transactions found for this address on Base\. Check the address and the network, or try an example above\./);
});

test('empty state: token-only history (no ETH payments to learn from)', () => {
  assert.ok(withRisks.risks.length, 'an example with token risks');
  const rb: Rulebook = { ...withRisks, payees: [], blocked: [], stats: { ...withRisks.stats, transfers: Math.max(1, withRisks.stats.transfers) } };
  const h = renderToStaticMarkup(<ResultSummary rb={rb} explorer="https://basescan.org" />);
  assert.match(h, /data-empty="token-only"/);
  assert.match(text(h), /Only token activity: no ETH payments to learn rules from\./);
});

test('result groups use the author’s real categories', () => {
  const h = text(renderToStaticMarkup(<RulebookView rb={withRisks} explorer="https://basescan.org" />));
  const bar = h.slice(0, h.indexOf('Look-alikes'));
  for (const name of [/allowed payees?/, /held back/, /paid once \(never proposed\)/, /planted look-alikes?/, /token risks?/]) assert.match(bar, name);
  assert.ok(!/unusual|new recipients/i.test(bar), 'no invented categories');
});
