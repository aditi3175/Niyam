import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { decodeAbiParameters, encodeAbiParameters, keccak256, parseAbiParameters, toBytes, toFunctionSelector, type Hex } from 'viem';
import { ROLES as SDK_ROLES, GuardConfigActionType, RoleConfigActionType, TxAction, GUARD_CONTROLLER_FUNCTION_SELECTORS as GC } from '@bloxchain/sdk';
import { authorRulebook, type Rulebook } from '@niyam/author';
import {
  encodeRulebook, reviewBatches, encodeActions, EncodeRefused, FORBIDDEN_SELECTORS, SYSTEM_SELECTORS, NIYAM_PAY_SELECTOR, ROLES, GAS,
  KNOWN_SIGNATURES, type Encoded,
} from '../src/index';

const here = dirname(fileURLToPath(import.meta.url));
const FIX = join(here, '..', '..', 'author', 'test', 'fixtures');
const fixtures = readdirSync(FIX).filter((f) => f.endsWith('.json')).map((f) => ({ file: f, rb: authorRulebook(JSON.parse(readFileSync(join(FIX, f), 'utf8')).history) }));
const lc = (s: string) => s.toLowerCase();
const NEVER = [GC.NATIVE_TRANSFER_SELECTOR, toFunctionSelector('transfer(address,uint256)'), toFunctionSelector('transferFrom(address,address,uint256)'), toFunctionSelector('approve(address,uint256)')].map(lc);

/** Decode every role grant straight from the calldata, independently of reviewBatches. */
function rawGrants(enc: Encoded) {
  return enc.batches.filter((b) => b.kind === 'role').flatMap((b) =>
    (decodeAbiParameters(parseAbiParameters('(uint8 actionType, bytes data)[]'), b.executionParams)[0] as readonly { actionType: number; data: Hex }[]).map((a) => {
      const [role, perm] = decodeAbiParameters(parseAbiParameters('bytes32, (bytes4, uint16, bytes4[])'), a.data) as [Hex, readonly [Hex, number, readonly Hex[]]];
      return { actionType: a.actionType, role: lc(role), selector: lc(perm[0]), bitmap: Number(perm[1]) };
    }));
}
function rawGuard(enc: Encoded) {
  return enc.batches.filter((b) => b.kind === 'guard').flatMap((b) =>
    (decodeAbiParameters(parseAbiParameters('(uint8 actionType, bytes data)[]'), b.executionParams)[0] as readonly { actionType: number; data: Hex }[]));
}

test('role hashes are keccak256 of the role names, not the SDK\'s double-encoded ROLES', () => {
  assert.equal(ROLES.OWNER, keccak256(toBytes('OWNER_ROLE')));
  assert.equal(ROLES.BROADCASTER, keccak256(toBytes('BROADCASTER_ROLE')));
  assert.notEqual(lc(String((SDK_ROLES as Record<string, string>).OWNER_ROLE)), lc(ROLES.OWNER));
  assert.equal(String((SDK_ROLES as Record<string, string>).OWNER_ROLE).length, 2 + 132, 'the SDK value is the hex of a hex string');
});

test('the known-signature table only maps selectors to signatures that hash to them', () => {
  for (const [sel, sig] of KNOWN_SIGNATURES) assert.equal(lc(toFunctionSelector(sig)), sel, sig);
  for (const s of NEVER) assert.ok(!KNOWN_SIGNATURES.has(s), 'no forbidden selector is registrable');
});

describe('every pinned rulebook', () => {
  for (const { file, rb } of fixtures) {
    describe(file, () => {
      const allTicks = [...rb.payees.filter((r) => !r.included), ...rb.targets].map((r) => r.id);
      const vaultPayees = rb.payees.filter((p) => p.included).map((p) => p.id);
      const variants: [string, Parameters<typeof encodeRulebook>[1]][] = [
        ['spend, default', {}],
        ['spend, every weak payee and every target ticked', { ticked: allTicks }],
        ['vault, every proposed payee', { profile: 'vault', vaultPayees }],
      ];
      for (const [label, opts] of variants) {
        test(`${label}: never a grant of native transfer, transfer, transferFrom or approve; never a gate`, () => {
          const enc = encodeRulebook(rb, opts);
          const P = opts?.profile === 'vault' ? { OWNER: 0b111, BROADCASTER: undefined } : { OWNER: 1 << TxAction.SIGN_META_REQUEST_AND_APPROVE, BROADCASTER: 1 << TxAction.EXECUTE_META_REQUEST_AND_APPROVE };
          const grants = rawGrants(enc);
          for (const g of grants) {
            assert.equal(g.actionType, RoleConfigActionType.ADD_FUNCTION_TO_ROLE, 'role batches only add functions to roles');
            assert.ok(!NEVER.includes(g.selector), `forbidden selector ${g.selector} granted`);
            assert.ok(!FORBIDDEN_SELECTORS[g.selector], `forbidden selector ${g.selector} granted`);
            assert.ok(!SYSTEM_SELECTORS[g.selector], `system selector ${g.selector} granted (a gate)`);
            assert.ok([lc(ROLES.OWNER), lc(ROLES.BROADCASTER)].includes(g.role), 'only OWNER and BROADCASTER');
            assert.equal(g.bitmap, g.role === lc(ROLES.OWNER) ? P.OWNER : P.BROADCASTER, 'exactly the profile\'s grant');
          }
          for (const a of rawGuard(enc)) assert.ok([GuardConfigActionType.REGISTER_FUNCTION, GuardConfigActionType.ADD_TARGET_TO_WHITELIST].includes(a.actionType as 0 | 2), 'guard batches only register and whitelist');
          const r = reviewBatches(enc, rb);
          assert.deepEqual(r.refusals, []);
          assert.equal(r.offerable, true);
          assert.equal(r.noForbiddenGrant, true);
        });
      }

      test('by default no contract target is in the Spend batch; the payee whitelist is the proposal\'s EOA payees', () => {
        const items = reviewBatches(encodeRulebook(rb), rb).batches.flatMap((b) => b.items);
        assert.ok(!items.some((i) => i.kind === 'whitelist' && i.selector !== lc(NIYAM_PAY_SELECTOR)), 'no target without a tick');
        assert.ok(!items.some((i) => i.kind === 'register' && i.selector !== lc(NIYAM_PAY_SELECTOR)));
      });

      test('ticked targets: whitelisted when the signature is known, otherwise not encodable', () => {
        const included = rb.targets.filter((t) => t.included).map((t) => t.id);
        const enc = encodeRulebook(rb, { ticked: included });
        const r = reviewBatches(enc, rb);
        const items = r.batches.flatMap((b) => b.items);
        const paid = items.filter((i) => i.kind === 'whitelist' && i.selector === lc(NIYAM_PAY_SELECTOR)).map((i) => lc((i as { target: string }).target)).sort();
        assert.deepEqual(paid, rb.payees.filter((p) => p.included && p.subjectKind === 'eoa').map((p) => lc(p.subject)).sort());
        const tgts = items.filter((i) => i.kind === 'whitelist' && i.selector !== lc(NIYAM_PAY_SELECTOR)).map((i) => `${lc((i as { target: string }).target)}:${i.selector}`).sort();
        const want = rb.targets.filter((t) => t.included && KNOWN_SIGNATURES.has(lc(t.selector!))).map((t) => `${lc(t.subject)}:${lc(t.selector!)}`).sort();
        assert.deepEqual(tgts, want);
        const unknown = rb.targets.filter((t) => t.included && !KNOWN_SIGNATURES.has(lc(t.selector!))).map((t) => t.id).sort();
        assert.deepEqual(enc.notEncodable.map((n) => n.ruleId).sort(), unknown);
        for (const z of rb.hazards) if (z.poison) assert.ok(!paid.includes(lc(z.poison)), 'a planted look-alike is never whitelisted');
      });
    });
  }
});

// ── focused cases on the 0x468B…9195 fixture (one strong payee with a planted look-alike) ──────────
const real = fixtures.find((f) => f.file === 'base-real-lookalike.json')!.rb;
const trader = fixtures.find((f) => f.file === 'base-active-trader.json')!.rb;

test('Vault: payees-only; niyamPay supports request/approve/cancel; OWNER alone is granted all three (from source)', () => {
  const p = real.payees[0]!;
  const enc = encodeRulebook(real, { profile: 'vault', vaultPayees: [p.id] });
  const r = reviewBatches(enc, real);
  assert.equal(r.offerable, true, r.refusals.join('; '));
  const items = r.batches.flatMap((b) => b.items);
  const reg = items.find((i) => i.kind === 'register') as { actions: string[] };
  assert.deepEqual(reg.actions, ['EXECUTE_TIME_DELAY_REQUEST', 'EXECUTE_TIME_DELAY_APPROVE', 'EXECUTE_TIME_DELAY_CANCEL']);
  const grants = items.filter((i) => i.kind === 'grant') as { role: string; actions: string[]; handlers: string[] }[];
  assert.deepEqual(grants.map((g) => [g.role, g.actions, g.handlers]), [['OWNER', ['EXECUTE_TIME_DELAY_REQUEST', 'EXECUTE_TIME_DELAY_APPROVE', 'EXECUTE_TIME_DELAY_CANCEL'], [lc(NIYAM_PAY_SELECTOR)]]]);
  assert.equal(r.hasTargets, false);
  assert.equal(encodeRulebook(real, { profile: 'vault' }).batches.length, 0, 'no Vault payee unless chosen');
  assert.throws(() => encodeRulebook(real, { profile: 'vault', ticked: [real.targets[0]!.id] }), EncodeRefused, 'the Vault never takes a target');
  assert.throws(() => encodeRulebook(real, { profile: 'vault', vaultPayees: ['payee:0xnot'] }), EncodeRefused);
  // A Spend-shaped grant on the Vault, or any broadcaster grant there, is refused by the review.
  const spendShaped = encodeRulebook(real, { ticked: [] });
  assert.equal(reviewBatches({ ...spendShaped, profile: 'vault' }, real).offerable, false);
});

test('a fresh account gets REGISTER(niyamPay) + whitelist; the role batch grants exactly sign to OWNER and execute to BROADCASTER', () => {
  const enc = encodeRulebook(real, { ticked: real.targets.filter((t) => t.included).map((t) => t.id) });
  const r = reviewBatches(enc, real);
  const items = r.batches.flatMap((b) => b.items);
  assert.deepEqual(items.filter((i) => i.kind === 'register').map((i) => (i as { signature: string }).signature)[0], 'niyamPay()');
  const g = items.filter((i) => i.kind === 'grant' && i.selector === lc(NIYAM_PAY_SELECTOR)) as { role: string; actions: string[]; handlers: string[] }[];
  assert.deepEqual(g.map((x) => [x.role, x.actions, x.handlers]), [
    ['OWNER', ['SIGN_META_REQUEST_AND_APPROVE'], [lc(NIYAM_PAY_SELECTOR)]],
    ['BROADCASTER', ['EXECUTE_META_REQUEST_AND_APPROVE'], [lc(NIYAM_PAY_SELECTOR)]],
  ]);
  assert.ok(r.hazardsFor[lc(real.payees[0]!.subject)]?.[0]?.verdict === 'planted', 'the planted look-alike is shown next to the payee it affects');
  assert.ok(enc.notEncodable.length >= 1 && enc.notEncodable.every((n) => /signature .* unknown/.test(n.reason)), '0xb19ec481 has no known signature');
});

test('account state: niyamPay already registered and the payee already whitelisted are not repeated', () => {
  const payee = real.payees[0]!.subject;
  const enc = encodeRulebook(real, { state: { registered: [NIYAM_PAY_SELECTOR], whitelist: { [NIYAM_PAY_SELECTOR]: [payee] }, grants: { OWNER: [NIYAM_PAY_SELECTOR] } } });
  const items = reviewBatches(enc, real).batches.flatMap((b) => b.items);
  assert.ok(!items.some((i) => i.kind === 'register'));
  assert.ok(!items.some((i) => i.kind === 'whitelist'));
  assert.deepEqual(items.filter((i) => i.kind === 'grant').map((i) => (i as { role: string }).role), ['BROADCASTER']);
});

test('ticking: a weak rule enters the batch only when ticked; a ticked id that is not a weak rule is refused', () => {
  const adv = fixtures.find((f) => f.file === 'base-adversarial-poisoning.json')!.rb;
  assert.equal(encodeRulebook(adv).batches.length, 0, 'nothing proposed by default');
  const id = adv.payees[0]!.id;
  const enc = encodeRulebook(adv, { ticked: [id] });
  assert.deepEqual(enc.approved, [id]);
  assert.throws(() => encodeRulebook(adv, { ticked: ['payee:0xnot-a-rule'] }), EncodeRefused);
  assert.throws(() => encodeRulebook(real, { ticked: [real.payees[0]!.id] }), EncodeRefused, 'an included payee is not tickable');
  assert.doesNotThrow(() => encodeRulebook(real, { ticked: [real.targets.find((t) => t.included)!.id] }), 'any target is tickable on Spend');
});

test('a blocked rulebook (coverage gap) is never encoded', () => {
  assert.throws(() => encodeRulebook({ ...real, blocked: ['History incomplete.'] }), EncodeRefused);
});

test('a target rule with a forbidden selector is refused outright; a system selector is not encodable', () => {
  const t = (selector: string) => ({ ...trader.targets[0]!, id: `target:x:${selector}`, selector: selector as Hex, included: true });
  for (const s of NEVER) assert.throws(() => encodeRulebook({ ...trader, targets: [t(s)] }, { ticked: [`target:x:${s}`] }), EncodeRefused, s);
  const sys = GC.GUARD_CONFIG_BATCH_EXECUTE_SELECTOR;
  const enc = encodeRulebook({ ...trader, payees: [], targets: [t(sys)] }, { ticked: [`target:x:${sys}`] });
  assert.equal(enc.batches.length, 0);
  assert.match(enc.notEncodable[0]!.reason, /gate/);
});

test('gas: config batches get their own inner limit (≥ the proof\'s 1.5M), sized to the batch; big batches split, guard parts first', () => {
  const enc = encodeRulebook(trader, { ticked: [...trader.payees.filter((p) => !p.included), ...trader.targets].map((r) => r.id) });
  for (const b of enc.batches) {
    assert.ok(BigInt(b.innerGas) >= GAS.innerConfigFloor);
    assert.ok(BigInt(b.innerGas) > GAS.innerCall);
    assert.equal(BigInt(b.outerGas), BigInt(b.innerGas) + GAS.outerOverhead);
  }
  assert.ok(enc.batches.length > 2, 'the active trader needs more than one guard part');
  const kinds = enc.batches.map((b) => b.kind);
  assert.deepEqual(kinds, [...kinds].sort((a, b) => (a === b ? 0 : a === 'guard' ? -1 : 1)));
  const small = encodeRulebook(real);
  assert.equal(small.batches.find((b) => b.kind === 'guard')!.innerGas, GAS.innerConfigFloor.toString(), 'REGISTER + one whitelist fits the proven 1.5M');
});

// ── tampering: whatever the review cannot explain, it refuses ───────────────────────────────────────
function tamper(enc: Encoded, kind: 'guard' | 'role', extra: { actionType: number; data: Hex }) {
  const batches = enc.batches.map((b) => {
    if (b.kind !== kind || b.part !== 1) return b;
    const actions = [...b.actions, extra];
    return { ...b, actions, executionParams: encodeActions(actions) };
  });
  return { ...enc, batches };
}
const grant = (role: Hex, selector: string, bits: number) => ({
  actionType: RoleConfigActionType.ADD_FUNCTION_TO_ROLE,
  data: encodeAbiParameters(parseAbiParameters('bytes32, (bytes4, uint16, bytes4[])'), [role, [selector as Hex, bits, [selector as Hex]]]),
});

test('tampered batches are not offered', () => {
  const enc = encodeRulebook(real);
  const cases: [string, Encoded][] = [
    ['grant native transfer to OWNER', tamper(enc, 'role', grant(ROLES.OWNER, GC.NATIVE_TRANSFER_SELECTOR, 1 << TxAction.SIGN_META_REQUEST_AND_APPROVE))],
    ['grant ERC-20 transfer to BROADCASTER', tamper(enc, 'role', grant(ROLES.BROADCASTER, '0xa9059cbb', 1 << TxAction.EXECUTE_META_REQUEST_AND_APPROVE))],
    ['grant niyamPay to RECOVERY', tamper(enc, 'role', grant(ROLES.RECOVERY, NIYAM_PAY_SELECTOR, 1 << TxAction.EXECUTE_TIME_DELAY_REQUEST))],
    ['grant OWNER both sign and execute', tamper(enc, 'role', grant(ROLES.OWNER, NIYAM_PAY_SELECTOR, (1 << 3) | (1 << 6)))],
    ['grant a system selector', tamper(enc, 'role', grant(ROLES.OWNER, GC.GUARD_CONFIG_BATCH_EXECUTE_SELECTOR, 1 << 3))],
    ['create a role', tamper(enc, 'role', { actionType: RoleConfigActionType.CREATE_ROLE, data: encodeAbiParameters(parseAbiParameters('string, uint256'), ['X', 1n]) })],
    ['add a wallet to a role', tamper(enc, 'role', { actionType: RoleConfigActionType.ADD_WALLET, data: encodeAbiParameters(parseAbiParameters('bytes32, address'), [ROLES.BROADCASTER, '0x000000000000000000000000000000000000beef']) })],
    ['whitelist an address outside the rulebook', tamper(enc, 'guard', { actionType: GuardConfigActionType.ADD_TARGET_TO_WHITELIST, data: encodeAbiParameters(parseAbiParameters('bytes4, address'), [NIYAM_PAY_SELECTOR, '0x25B5fF71c27f903a3AEe1dF8aB6E4aE10A6a016d']) })],
    ['unregister a function', tamper(enc, 'guard', { actionType: GuardConfigActionType.UNREGISTER_FUNCTION, data: encodeAbiParameters(parseAbiParameters('bytes4, bool'), [NIYAM_PAY_SELECTOR, false]) })],
    ['params differ from listed actions', { ...enc, batches: enc.batches.map((b, i) => (i === 0 ? { ...b, executionParams: encodeActions([]) } : b)) }],
    ['batch aimed at another executor', { ...enc, batches: enc.batches.map((b, i) => (i === 0 ? { ...b, executionSelector: GC.REQUEST_AND_APPROVE_EXECUTION_SELECTOR } : b)) }],
    ['a rule claimed approved but missing from the batch', { ...enc, approved: [...enc.approved, real.targets.find((t) => t.included)!.id] }],
    ['the same batch presented as the Vault\'s', { ...enc, profile: 'vault' as const }],
  ];
  for (const [name, e] of cases) {
    const r = reviewBatches(e, real);
    assert.equal(r.offerable, false, name);
    assert.ok(r.refusals.length > 0, name);
  }
  assert.equal(reviewBatches(enc, real).offerable, true, 'the untampered batch is offered');
});
