/** The pre-/scan links keep working: each old URL answers with its new page. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { legacyRedirect } from '../app/legacy-links';
import { EXAMPLES, exampleFor, scanPath, setupPath } from '../app/scan-data';

const go = (url: string) => { const u = new URL(url, 'http://x'); return legacyRedirect(u.pathname, u.searchParams); };
const A = '0xf8a3079F8CE0882725C12B17AAC36680a47925a8';

test('old home links go to /scan', () => {
  assert.equal(go(`/?address=${A}&network=base`), `/scan/base/${A}`);
  assert.equal(go(`/?address=${A}&network=base-sepolia`), `/scan/base-sepolia/${A}`);
  assert.equal(go(`/?address=${A}`), `/scan/base/${A}`, 'no network: Base, as the old form defaulted');
  for (const x of EXAMPLES) assert.equal(go(`/?example=${x.id}`), `/scan/base/${x.rulebook.subject}`);
  assert.equal(go('/'), null, 'the home page itself stays');
  assert.equal(go('/?address=0x123'), null, 'not an address: stay home');
  assert.equal(go(`/?address=${A}&network=toString`), null, 'an inherited name is not a network');
});

test('old /provision links go to /setup, or home', () => {
  assert.equal(go(`/provision?address=${A}&network=base`), `/scan/base/${A}/setup`);
  for (const x of EXAMPLES) assert.equal(go(`/provision?example=${x.id}`), `/scan/base/${x.rulebook.subject}/setup`);
  assert.equal(go('/provision'), '/');
});

test('an example address opens the example; ?live=1 asks for a live scan', () => {
  for (const x of EXAMPLES) assert.equal(exampleFor('base', x.rulebook.subject.toLowerCase())?.id, x.id);
  assert.equal(exampleFor('base-sepolia', EXAMPLES[0]!.rulebook.subject), null);
  assert.equal(scanPath('base', A, true), `/scan/base/${A}?live=1`);
  assert.equal(setupPath('base', A), `/scan/base/${A}/setup`);
});
