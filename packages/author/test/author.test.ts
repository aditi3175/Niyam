import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import type Anthropic from '@anthropic-ai/sdk';
import type { History } from '@niyam/reader';
import { authorRulebook, allRules, assertInvariants, mostlyTokens, enrichWithModel, findLookalikePairs, isAcceptableSentence, percentile, type Rulebook } from '../src/index';
import { expectedOf } from './expected';

const here = dirname(fileURLToPath(import.meta.url));
const FIX = join(here, 'fixtures');
const fixtures = readdirSync(FIX).filter((f) => f.endsWith('.json')).map((f) => ({ file: f, ...JSON.parse(readFileSync(join(FIX, f), 'utf8')) }));
const lc = (a: string) => a.toLowerCase();

/** Every address that appears in the subject's own history (§8 invariant 2). */
function historyAddresses(h: History): Set<string> {
  const s = new Set<string>([lc(h.subject)]);
  for (const t of h.transfers) { s.add(lc(t.from)); s.add(lc(t.to)); if (t.token) s.add(lc(t.token)); }
  for (const c of h.calls) s.add(lc(c.to));
  for (const a of h.approvals) { s.add(lc(a.spender)); s.add(lc(a.token)); }
  return s;
}
/** Every 0x-address string anywhere in the rulebook JSON (a stricter check than walking known fields). */
function addressesIn(rb: Rulebook): string[] {
  return [...JSON.stringify({ ...rb, coverage: undefined }).matchAll(/0x[0-9a-fA-F]{40}(?![0-9a-fA-F])/g)].map((m) => lc(m[0]));
}

describe('pinned fixtures', () => {
  test('at least three real Base histories and one adversarial fixture are pinned', () => {
    const real = fixtures.filter((f) => !f.meta.synthetic && f.meta.network === 'base');
    const adv = fixtures.filter((f) => f.meta.synthetic);
    assert.ok(real.length >= 3, `expected ≥3 real Base fixtures, found ${real.length}`);
    assert.ok(adv.length >= 1, 'expected an adversarial fixture');
  });

  for (const f of fixtures) {
    describe(f.file, () => {
      const h: History = f.history;
      const rb = authorRulebook(h);

      test('payee and target sets match the pinned expectation', () => {
        const got = expectedOf(rb);
        assert.deepEqual(got.includedPayees, f.expected.includedPayees);
        assert.deepEqual(got.weakPayees, f.expected.weakPayees);
        assert.deepEqual(got.includedTargets, f.expected.includedTargets);
        assert.deepEqual(got.weakTargets, f.expected.weakTargets);
        assert.deepEqual(got.hazardPairs, f.expected.hazardPairs);
        assert.deepEqual(got.highHazardPairs, f.expected.highHazardPairs);
      });

      test('no address outside the subject\'s own history appears anywhere in the rulebook', () => {
        const known = historyAddresses(h);
        const stray = addressesIn(rb).filter((a) => !known.has(a));
        assert.deepEqual([...new Set(stray)], []);
      });

      test('every included payee is an EOA paid ≥2 times, strong, and in a look-alike pair only as the genuine side of a planted one', () => {
        for (const p of rb.payees.filter((x) => x.included)) {
          assert.equal(p.subjectKind, 'eoa');
          assert.ok(p.evidence.occurrences >= 2);
          assert.equal(p.confidence, 'strong');
          for (const z of rb.hazards.filter((x) => lc(x.a) === lc(p.subject) || lc(x.b) === lc(p.subject))) {
            assert.equal(z.verdict, 'planted'); assert.equal(lc(z.genuine!), lc(p.subject));
            assert.equal(z.signed[z.poison!]!.interactions, 0);
          }
        }
        for (const z of rb.hazards) if (z.poison) assert.ok(!allRules(rb).some((r) => r.included && lc(r.subject) === lc(z.poison!)));
      });

      test('evidence counts are recomputable from the history', () => {
        for (const p of rb.payees) {
          const paid = h.transfers.filter((t) => t.direction === 'out' && t.initiatedBySubject && lc(t.to) === lc(p.subject) && BigInt(t.value) > 0n);
          assert.equal(p.evidence.occurrences, paid.length, p.id);
          assert.equal(p.assets!.reduce((x, a) => x + a.count, 0), paid.length, p.id);
          assert.equal(p.assets!.find((a) => a.asset === 'ETH')?.count ?? 0, paid.filter((t) => t.kind === 'native').length, p.id);
        }
        for (const t of rb.targets) {
          const n = h.calls.filter((c) => c.success && lc(c.to) === lc(t.subject) && c.selector === t.selector).length;
          assert.equal(t.evidence.occurrences, n, t.id);
        }
      });

      test('no ERC-20 or approval activity becomes an enforced rule; caps are advisory', () => {
        for (const t of rb.targets) assert.ok(!['0xa9059cbb', '0x23b872dd', '0x095ea7b3'].includes(t.selector!), t.id);
        for (const r of rb.advisory) assert.equal(r.included, false);
        for (const r of rb.revokes) assert.equal(r.included, false);
        assert.equal(rb.coverage.complete, rb.blocked.length === 0);
      });

      if (f.meta.synthetic) {
        test('adversarial: the subject paid both sides, so both are weak, excluded, flagged high, and the page is told loudly', () => {
          const L = lc(f.meta.lookalike), P = lc(f.meta.imitated);
          const pair = rb.hazards.find((z) => [lc(z.a), lc(z.b)].sort().join('|') === [L, P].sort().join('|'));
          assert.ok(pair, 'pair detected');
          assert.equal(pair!.severity, 'high');
          assert.ok(pair!.roles[pair!.a]!.length > 0 && pair!.roles[pair!.b]!.length > 0);
          const lRule = rb.payees.find((p) => lc(p.subject) === L);
          assert.ok(lRule, 'the look-alike was paid twice, so it is listed');
          assert.equal(lRule!.confidence, 'weak'); assert.equal(lRule!.included, false);
          const pRule = rb.payees.find((p) => lc(p.subject) === P)!;
          assert.equal(pRule.confidence, 'weak'); assert.equal(pRule.included, false);
          assert.ok(!f.expected.includedPayees.includes(L));
          const roles = Object.values(pair!.roles).flat().join(' ');
          assert.match(roles, /zero-value/);
          assert.equal(pair!.verdict, 'paid-both');
          assert.equal(lc(pair!.suspect!), L, 'the look-alike appeared later, so it is the suspect');
          assert.match(lRule!.reasons.join(' '), /You may have paid a look-alike/);
          assert.ok(rb.alerts.some((a) => /You may have paid a look-alike/.test(a)));
        });
      }
    });
  }
});

// ── unit tests on a small hand-built history ──────────────────────────────────────────────────────
const S = '0x1000000000000000000000000000000000000001' as const;
const A = '0xaaaa00000000000000000000000000000000000a' as const;
const B = '0xbbbb00000000000000000000000000000000000b' as const;
const ROUTER = '0xcccc00000000000000000000000000000000000c' as const;
const TOKEN = '0xdddd00000000000000000000000000000000000d' as const;
const SPENDER = '0xeeee00000000000000000000000000000000000e' as const;
let n = 0;
const h0x = () => `0x${(++n).toString(16).padStart(64, '0')}` as `0x${string}`;
const pay = (to: `0x${string}`, wei: bigint, ts: number) => ({ kind: 'native' as const, direction: 'out' as const, hash: h0x(), blockNumber: ts, timestamp: ts, from: S, to, value: wei.toString(), initiatedBySubject: true });
function mini(over: Partial<History> = {}): History {
  return {
    subject: S, subjectKind: 'eoa', network: 'base', chainId: 8453, provider: 'alchemy', fetchedAt: '', tipBlock: 10_000_000, balanceWei: (10n ** 18n).toString(), nonce: 0,
    transfers: [pay(A, 10n ** 15n, 1_700_000_000), pay(A, 2n * 10n ** 15n, 1_700_100_000), pay(B, 10n ** 15n, 1_700_200_000)],
    calls: [
      { hash: h0x(), blockNumber: 1, timestamp: 1_700_000_100, to: ROUTER, selector: '0x3593564c', value: '0', success: true },
      { hash: h0x(), blockNumber: 2, timestamp: 1_700_000_200, to: ROUTER, selector: '0x3593564c', value: '0', success: true },
      { hash: h0x(), blockNumber: 3, timestamp: 1_700_000_300, to: TOKEN, selector: '0x095ea7b3', value: '0', success: true },
      { hash: h0x(), blockNumber: 4, timestamp: 1_700_000_400, to: ROUTER, selector: '0x12345678', value: '0', success: false },
    ],
    approvals: [{ token: TOKEN, spender: SPENDER, allowance: (2n ** 256n - 1n).toString(), unlimited: true, lastApprovalBlock: 3, lastApprovalTime: 1_700_000_300, lastApprovalTx: h0x() }],
    counterparties: { [A]: 'eoa', [B]: 'eoa', [ROUTER]: 'contract', [TOKEN]: 'contract', [SPENDER]: 'contract' },
    coverage: { fromBlock: 0, toBlock: 10_000_000, complete: true, gaps: [], notes: [] },
    ...over,
  };
}

test('payee seen once is never proposed; twice is', () => {
  const rb = authorRulebook(mini());
  assert.deepEqual(rb.payees.map((p) => lc(p.subject)), [lc(A)]);
  assert.equal(rb.stats.paidOnce, 1);
});

test('approve() calls and approvals become risks, never targets; failed calls are not targets', () => {
  const rb = authorRulebook(mini());
  assert.deepEqual(rb.targets.map((t) => t.selector), ['0x3593564c']);
  assert.ok(rb.risks.some((r) => r.kind === 'token-call' && r.subject === TOKEN));
  assert.ok(rb.risks.some((r) => r.kind === 'approval' && r.unlimited));
  assert.equal(rb.revokes.length, 1); assert.equal(rb.revokes[0]!.included, false);
});

test('advisory cap is the 90th percentile and is never included', () => {
  const rb = authorRulebook(mini());
  const cap = rb.advisory.find((r) => r.kind === 'cap')!;
  assert.equal(cap.evidence.totalValue, (2n * 10n ** 15n).toString());
  assert.equal(cap.included, false);
  assert.equal(percentile([1n, 2n, 3n, 4n, 5n, 6n, 7n, 8n, 9n, 10n], 0.9), 9n);
});

test('a contract recipient of ETH is a risk, not a payee', () => {
  const h = mini({ transfers: [pay(ROUTER, 1n, 1), pay(ROUTER, 1n, 2)] });
  const rb = authorRulebook(h);
  assert.equal(rb.payees.length, 0);
  assert.ok(rb.risks.some((r) => r.kind === 'native-to-contract'));
});

test('an EIP-7702-delegated payee is weak', () => {
  const h = mini(); h.counterparties[A] = 'delegated-eoa';
  const p = authorRulebook(h).payees[0]!;
  assert.equal(p.confidence, 'weak'); assert.equal(p.included, false);
});

test('incomplete coverage blocks the batch', () => {
  const rb = authorRulebook(mini({ coverage: { fromBlock: 0, toBlock: 1, complete: false, gaps: [{ source: 'approvals', fromBlock: 5, toBlock: 9, reason: 'x' }], notes: [] } }));
  assert.equal(rb.blocked.length, 1);
});

// ── look-alike verdicts (§5.2): one test per branch ──────────────────────────────────────────────
const L = '0xaaaa11111111111111111111111111111111111f' as const; // shares 'aaaa' with A
const spoofIn = (from: `0x${string}`, ts: number) => ({ kind: 'erc20' as const, direction: 'in' as const, hash: h0x(), blockNumber: ts, timestamp: ts, from, to: S, value: '0', token: TOKEN, initiatedBySubject: false });

test('planted: A paid twice, look-alike L only spoofed in → A strong and included with a planted note; L never proposed', () => {
  const h = mini();
  const spoof = spoofIn(L, 1_700_300_000);
  h.transfers.push(spoof, { kind: 'erc20', direction: 'out', hash: h0x(), blockNumber: 9, timestamp: 1_700_300_100, from: S, to: L, value: '0', token: TOKEN, initiatedBySubject: false }); // unsigned transferFrom
  h.counterparties[L] = 'eoa';
  const rb = authorRulebook(h);
  const z = rb.hazards[0]!;
  assert.equal(z.verdict, 'planted'); assert.equal(lc(z.genuine!), lc(A)); assert.equal(lc(z.poison!), lc(L));
  const a = rb.payees.find((p) => lc(p.subject) === lc(A))!;
  assert.equal(a.confidence, 'strong'); assert.equal(a.included, true);
  assert.deepEqual(a.planted, [{ address: L, firstSeen: 1_700_300_000, tx: spoof.hash }]);
  assert.ok(!rb.payees.some((p) => lc(p.subject) === lc(L)));
  assert.deepEqual(rb.alerts, []);
});

test('paid-both: the subject signed payments to A and to L → both weak, excluded, and a loud alert', () => {
  const h = mini();
  h.transfers.push(spoofIn(L, 1_700_300_000), pay(L, 10n ** 15n, 1_700_400_000), pay(L, 10n ** 15n, 1_700_500_000));
  h.counterparties[L] = 'eoa';
  const rb = authorRulebook(h);
  const z = rb.hazards[0]!;
  assert.equal(z.verdict, 'paid-both'); assert.equal(lc(z.suspect!), lc(L));
  assert.equal(z.signed[L]!.payments, 2); assert.equal(z.signed[L]!.paidWei, (2n * 10n ** 15n).toString());
  for (const p of rb.payees.filter((x) => [lc(A), lc(L)].includes(lc(x.subject)))) {
    assert.equal(p.confidence, 'weak'); assert.equal(p.included, false);
    assert.match(p.reasons.join(' '), /You may have paid a look-alike/);
  }
  assert.equal(rb.alerts.length, 1);
});

test('paid-both counts one signed payment to the look-alike: a single mistaken payment is enough to flag', () => {
  const h = mini();
  h.transfers.push(pay(L, 10n ** 15n, 1_700_400_000));
  h.counterparties[L] = 'eoa';
  const rb = authorRulebook(h);
  assert.equal(rb.hazards[0]!.verdict, 'paid-both');
  assert.equal(rb.payees.find((p) => lc(p.subject) === lc(A))!.included, false);
});

test('unclear: L has a subject-signed interaction that is not a payment (a call) → both stay weak, no planted note', () => {
  const h = mini();
  h.transfers.push(spoofIn(L, 1_700_300_000));
  h.calls.push({ hash: h0x(), blockNumber: 10, timestamp: 1_700_300_500, to: L, selector: '0x12345678', value: '0', success: false });
  h.counterparties[L] = 'delegated-eoa';
  const rb = authorRulebook(h);
  assert.equal(rb.hazards[0]!.verdict, 'unclear');
  const a = rb.payees.find((p) => lc(p.subject) === lc(A))!;
  assert.equal(a.confidence, 'weak'); assert.equal(a.included, false); assert.equal(a.planted, undefined);
  assert.match(a.reasons.join(' '), /In a look-alike pair/);
});

test('unclear: the genuine side was paid only once → not a payee, and the pair is not called planted', () => {
  const h = mini();
  h.transfers.push(spoofIn('0xbbbb22222222222222222222222222222222222b', 1_700_300_000));
  h.counterparties['0xbbbb22222222222222222222222222222222222b'] = 'eoa';
  const rb = authorRulebook(h);
  assert.equal(rb.hazards[0]!.verdict, 'unclear');
  assert.ok(!rb.payees.some((p) => lc(p.subject) === lc(B)));
});

test('payee assets: token payments count toward ≥2 and are listed per asset; ETH total stays ETH-only', () => {
  const h = mini();
  h.transfers.push({ kind: 'erc20', direction: 'out', hash: h0x(), blockNumber: 11, timestamp: 1_700_600_000, from: S, to: B, value: '5000000', token: TOKEN, tokenSymbol: 'USDC', tokenDecimals: 6, initiatedBySubject: true });
  h.transfers.push({ kind: 'erc20', direction: 'out', hash: h0x(), blockNumber: 12, timestamp: 1_700_700_000, from: S, to: B, value: '7000000', token: TOKEN, tokenSymbol: 'USDC', tokenDecimals: 6, initiatedBySubject: true });
  const b = authorRulebook(h).payees.find((p) => lc(p.subject) === lc(B))!;
  assert.equal(b.included, true); assert.equal(b.evidence.occurrences, 3);
  assert.deepEqual(b.assets, [{ asset: 'ETH', count: 1, totalValue: (10n ** 15n).toString() }, { asset: TOKEN, symbol: 'USDC', count: 2, totalValue: '12000000' }]);
  assert.equal(b.evidence.totalValue, (10n ** 15n).toString());
  assert.equal(mostlyTokens(b), true);
  assert.equal(mostlyTokens(authorRulebook(h).payees.find((p) => lc(p.subject) === lc(A))!), false);
});

test('invariant: a strong rule in a look-alike pair whose partner has signed interactions is rejected', () => {
  const h = mini();
  h.transfers.push(spoofIn(L, 1_700_300_000));
  h.counterparties[L] = 'eoa';
  const rb = authorRulebook(h);
  h.transfers.push(pay(L, 1n, 1_700_900_000)); // history now says the subject paid L: the rulebook no longer fits it
  assert.throws(() => assertInvariants(rb, h), /has subject-signed interactions/);
});

test('mint/burn sinks are never a look-alike pair', () => {
  assert.equal(findLookalikePairs(['0x0000000000000000000000000000000000000000', '0x000000000000000000000000000000000000dEaD']).length, 0);
});

test('findLookalikePairs: prefix or suffix ≥4, no self-pairs, no duplicates', () => {
  const pairs = findLookalikePairs([A, '0xaaaa99999999999999999999999999999999000a', B, '0x1234000000000000000000000000000000000bbb']);
  assert.equal(pairs.length, 1);
  assert.equal(pairs[0]!.prefix, 4); assert.equal(pairs[0]!.suffix, 4);
});

describe('model enrichment', () => {
  const fakeClient = (out: unknown, stop = 'end_turn') => ({ beta: { messages: { parse: async (p: any) => { assert.equal(p.model, 'claude-sonnet-5-5'); return { stop_reason: stop, parsed_output: out }; } } } }) as unknown as Anthropic;

  test('without credentials the rulebook is unchanged and says so', async () => {
    const saved = process.env.ANTHROPIC_API_KEY; delete process.env.ANTHROPIC_API_KEY;
    const rb = authorRulebook(mini());
    const out = await enrichWithModel(rb);
    assert.equal(out.model.used, false);
    assert.deepEqual(allRules(out).map((r) => r.rationaleSource), allRules(rb).map(() => 'template'));
    if (saved) process.env.ANTHROPIC_API_KEY = saved;
  });

  test('accepts digit-free sentences, rejects any with a number, ignores labels for addresses it was not given', async () => {
    const rb = authorRulebook(mini());
    const payee = rb.payees[0]!.id, target = rb.targets[0]!.id;
    const out = await enrichWithModel(rb, { client: fakeClient({
      rationales: [{ id: payee, sentence: 'You pay this person regularly from this wallet.' }, { id: target, sentence: 'Called 2 times, so it is trusted.' }],
      labels: [{ address: ROUTER, label: 'dex-router' }, { address: A, label: 'bridge' }, { address: '0x9999999999999999999999999999999999999999', label: 'exchange' }],
    }) });
    assert.equal(out.payees[0]!.rationaleSource, 'model');
    assert.equal(out.targets[0]!.rationaleSource, 'template', 'a sentence with a digit is rejected');
    assert.equal(out.counterparties.find((c) => c.address === ROUTER)!.label, 'dex-router');
    assert.equal(out.counterparties.find((c) => c.address === A)!.label, 'unknown', 'an EOA cannot be a bridge');
    assert.ok(!out.counterparties.some((c) => lc(c.address) === '0x9999999999999999999999999999999999999999'));
    assert.match(out.model.note, /rejected/);
  });

  test('a refusal keeps templates', async () => {
    const out = await enrichWithModel(authorRulebook(mini()), { client: fakeClient(null, 'refusal') });
    assert.equal(out.model.used, false);
  });

  test('isAcceptableSentence', () => {
    assert.ok(isAcceptableSentence('A plain sentence.'));
    assert.ok(!isAcceptableSentence('Paid three times on 2025-01-01.'));
    assert.ok(!isAcceptableSentence('Visit https://x.y'));
    assert.ok(!isAcceptableSentence('Send to 0xabc.'));
  });
});
