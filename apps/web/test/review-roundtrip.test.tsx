/**
 * Round trip, ARCHITECTURE §8 invariant 4: encode a rulebook, decode the calldata independently, and assert the
 * decoded batches exactly equal what the review screen renders: same lines, same order, same fields. A batch
 * the review cannot explain renders no line at all.
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { decodeAbiParameters, encodeAbiParameters, keccak256, parseAbiParameters, toBytes, toFunctionSelector, type Hex } from 'viem';
import { authorRulebook, type Rulebook } from '@niyam/author';
import { encodeRulebook, reviewBatches, encodeActions, NOT_GRANTED_LINE, TARGET_CAVEAT, NIYAM_PAY_SELECTOR, type Encoded } from '@niyam/encoder';
import { ReviewScreen, BatchDiff } from '../app/review-screen';

const here = dirname(fileURLToPath(import.meta.url));
const FIX = join(here, '..', '..', '..', 'packages', 'author', 'test', 'fixtures');
const fixtures = readdirSync(FIX).filter((f) => f.endsWith('.json')).map((f) => ({ file: f, rb: authorRulebook(JSON.parse(readFileSync(join(FIX, f), 'utf8')).history) as Rulebook }));
const EXPLORER = 'https://basescan.org';
const lc = (s: string) => s.toLowerCase();
const NIYAM_PAY = NIYAM_PAY_SELECTOR.toLowerCase();

// Independent of @niyam/encoder's review: role names and action names are rebuilt here from first principles.
const ROLE_BY_HASH: Record<string, string> = Object.fromEntries(['OWNER', 'BROADCASTER', 'RECOVERY'].map((r) => [lc(keccak256(toBytes(`${r}_ROLE`))), r]));
const ACTIONS = ['EXECUTE_TIME_DELAY_REQUEST', 'EXECUTE_TIME_DELAY_APPROVE', 'EXECUTE_TIME_DELAY_CANCEL', 'SIGN_META_REQUEST_AND_APPROVE', 'SIGN_META_APPROVE', 'SIGN_META_CANCEL', 'EXECUTE_META_REQUEST_AND_APPROVE', 'EXECUTE_META_APPROVE', 'EXECUTE_META_CANCEL'];

type Line = Record<string, string>;

/** Decode the calldata of every batch into the fields a line must show. */
function decodeAll(enc: Encoded): Line[] {
  return enc.batches.flatMap((b) => {
    const batch = `${b.kind}-${b.part}`;
    const profile = enc.profile;
    const actions = decodeAbiParameters(parseAbiParameters('(uint8 actionType, bytes data)[]'), b.executionParams)[0] as readonly { actionType: number; data: Hex }[];
    return actions.map((a, index): Line => {
      const base = { profile, batch, index: String(index) };
      if (b.kind === 'guard' && a.actionType === 2) {
        const [sig, , acts] = decodeAbiParameters(parseAbiParameters('string, string, uint8[]'), a.data) as [string, string, readonly number[]];
        return { ...base, kind: 'register', selector: lc(toFunctionSelector(sig)), signature: sig, actions: acts.map((x) => ACTIONS[x]!).join(',') };
      }
      if (b.kind === 'guard' && a.actionType === 0) {
        const [sel, target] = decodeAbiParameters(parseAbiParameters('bytes4, address'), a.data) as [Hex, Hex];
        return { ...base, kind: 'whitelist', selector: lc(sel), target: lc(target) };
      }
      if (b.kind === 'role' && a.actionType === 4) {
        const [role, perm] = decodeAbiParameters(parseAbiParameters('bytes32, (bytes4, uint16, bytes4[])'), a.data) as [Hex, readonly [Hex, number, readonly Hex[]]];
        return { ...base, kind: 'grant', selector: lc(perm[0]), role: ROLE_BY_HASH[lc(role)] ?? role, actions: ACTIONS.filter((_, i) => perm[1] & (1 << i)).join(',') };
      }
      return { ...base, kind: `unknown-${b.kind}-${a.actionType}` };
    });
  });
}

/** Every rendered line, with its data attributes and its visible text. */
function rendered(html: string): (Line & { text: string })[] {
  const out: (Line & { text: string })[] = [];
  const re = /<li ([^>]*data-review-item[^>]*)>([\s\S]*?)<\/li>(?=\s*(?:<li [^>]*data-review-item|<\/ol>))/g;
  for (const m of html.matchAll(re)) {
    const attrs: Line = {};
    for (const a of m[1]!.matchAll(/data-([a-z-]+)="([^"]*)"/g)) if (a[1] !== 'review-item') attrs[a[1]!] = a[2]!;
    out.push({ ...attrs, text: m[2]!.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&') });
  }
  return out;
}

describe('review screen round trip', () => {
  for (const { file, rb } of fixtures) {
    const proposed = rb.payees.filter((p) => p.included).map((p) => p.id);
    const allTicks = [...rb.payees.filter((r) => !r.included), ...rb.targets].map((r) => r.id);
    const variants: [string, string[], string[]][] = [
      ['default: Vault = the most-paid payee, Spend = proposed payees, no target', [], proposed.slice(0, 1)],
      ['every weak payee and every target ticked, every payee on the Vault', allTicks, [...proposed, ...rb.payees.filter((p) => !p.included).map((p) => p.id)]],
    ];
    for (const [label, ticked, vaultPayees] of variants) {
      test(`${file} (${label}): the decoded batches of both accounts exactly equal the rendered lines`, () => {
        const vault = encodeRulebook(rb, { profile: 'vault', ticked: ticked.filter((id) => id.startsWith('payee:')), vaultPayees });
        const spend = encodeRulebook(rb, { profile: 'spend', ticked });
        const decoded = [...decodeAll(vault), ...decodeAll(spend)];
        const html = renderToStaticMarkup(<ReviewScreen rb={rb} explorer={EXPLORER} initialTicked={ticked} initialVaultPayees={vaultPayees} />);
        const lines = rendered(html);
        assert.deepEqual(lines.map(({ text, ...l }) => l), decoded, '100% of both accounts batches, nothing more, same order');
        assert.ok(decoded.every((d) => !(d.kind ?? '').startsWith('unknown')), 'every action is one Niyam encodes');
        assert.ok(!decoded.some((d) => d.profile === 'vault' && d.kind === 'whitelist' && d.selector !== NIYAM_PAY), 'the Vault never whitelists a contract');
        for (const l of lines) {
          assert.ok(l.text.includes(l.selector!), `${l.batch}#${l.index}: selector shown`);
          if (l.target) assert.ok(l.text.toLowerCase().includes(l.target), `${l.batch}#${l.index}: the FULL target address is shown`);
          if (l.role) assert.ok(l.text.includes(l.role) && l.actions!.split(",").every((x) => l.text.includes(x)), `${l.batch}#${l.index}: role and grant shown`);
          if (l.target && l.selector !== NIYAM_PAY) assert.ok(l.text.includes(TARGET_CAVEAT), `${l.batch}#${l.index}: router caveat beside the ticked target`);
        }
        if (decoded.length) assert.ok(html.includes(NOT_GRANTED_LINE), 'the not-granted line is shown verbatim');
        const spendTargets = decoded.some((d) => d.profile === 'spend' && d.kind === 'whitelist' && d.selector !== NIYAM_PAY);
        const spendHtml = html.slice(html.indexOf('data-review-profile="spend"'));
        if (!spendTargets) assert.ok(!spendHtml.includes('This batch allows contract calls'), 'no caveat over a payees-only Spend batch');
        assert.ok(!html.includes('data-review-refused'));
        if (rb.advisory.some((a) => a.kind === 'cap')) assert.match(html, /advisory<\/span> Payment-size flag[\s\S]*Not enforced on-chain/);
      });
    }
  }

  test('a batch the review cannot explain renders no line and is not offered', () => {
    const rb = fixtures.find((f) => f.file === 'base-real-lookalike.json')!.rb;
    const enc = encodeRulebook(rb);
    const extra = { actionType: 4, data: encodeAbiParameters(parseAbiParameters('bytes32, (bytes4, uint16, bytes4[])'), [keccak256(toBytes('OWNER_ROLE')), ['0xd8cb519d', 1 << 3, ['0xd8cb519d']]]) };
    const bad: Encoded = { ...enc, batches: enc.batches.map((b) => (b.kind === 'role' ? { ...b, actions: [...b.actions, extra], executionParams: encodeActions([...b.actions, extra]) } : b)) };
    const review = reviewBatches(bad, rb);
    assert.equal(review.offerable, false);
    const html = renderToStaticMarkup(<BatchDiff review={review} rules={new Map()} explorer={EXPLORER} partners={new Map()} />);
    assert.equal(rendered(html).length, 0, 'no line of an unexplainable batch is rendered');
    assert.match(html, /data-review-refused/);
    assert.match(html, /not offered/);
    assert.ok(!html.includes(NOT_GRANTED_LINE), 'the guarantee line is never shown over a refused batch');
  });

  test('full addresses on this screen: the start and end shared with the look-alike highlighted, the middle dimmed', () => {
    const rb = fixtures.find((f) => f.file === 'base-real-lookalike.json')!.rb;
    const html = renderToStaticMarkup(<ReviewScreen rb={rb} explorer={EXPLORER} />);
    const payee = rb.payees.find((p) => p.included)!.subject;
    const z = rb.hazards.find((h) => h.verdict === 'planted')!;
    const m = html.match(new RegExp(`<code class="full-addr">((?:(?!</code>).)*)</code>`, 'g'))!.find((c) => c.replace(/<[^>]+>/g, '').toLowerCase().includes(payee.toLowerCase().slice(2)))!;
    assert.ok(m, 'the payee is rendered in full');
    const marks = [...m.matchAll(/<mark class="same">([^<]*)<\/mark>/g)].map((x) => x[1]);
    assert.deepEqual(marks, [payee.slice(0, 2 + z.sharedPrefix), payee.slice(42 - z.sharedSuffix)], 'the shared start and end are highlighted');
    assert.match(m, new RegExp(`<span class="differ">${payee.slice(2 + z.sharedPrefix, 42 - z.sharedSuffix)}</span>`), 'the differing middle is dimmed');
    assert.ok(!html.includes('…'), 'no shortened address on the review screen');
  });

  test('the planted look-alike is named next to the payee and never appears as a line', () => {
    const rb = fixtures.find((f) => f.file === 'base-real-lookalike.json')!.rb;
    const html = renderToStaticMarkup(<ReviewScreen rb={rb} explorer={EXPLORER} />);
    const poison = rb.hazards.find((z) => z.verdict === 'planted')!.poison!;
    assert.ok(!rendered(html).some((l) => l.target === lc(poison)));
    assert.match(html, /a look-alike was planted in your history/);
  });
});
