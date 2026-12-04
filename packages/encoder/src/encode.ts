import { encodeAbiParameters, parseAbiParameters, type Address, type Hex } from 'viem';
import {
  encodeRegisterFunction,
  encodeAddTargetToWhitelist,
  encodeAddFunctionToRole,
  guardConfigBatchExecutionParams,
  roleConfigBatchExecutionParams,
} from '@bloxchain/sdk';
import type { Rule, Rulebook } from '@niyam/author';
import {
  FORBIDDEN_SELECTORS, GAS, GC, GC_OPS, PROFILES, GuardConfigActionType, NIYAM_PAY_OPERATION, NIYAM_PAY_SELECTOR, NIYAM_PAY_SIGNATURE,
  RBAC, RBAC_OPS, ROLES, RoleConfigActionType, SYSTEM_SELECTORS, lc, type Profile,
} from './constants';
import { signatureOf } from './signatures';

/** One Bloxchain config batch, ready to sign: the owner signs it, the account's broadcaster submits it. */
export interface EncodedBatch {
  kind: 'guard' | 'role';
  /** 1-based; a batch too large for one transaction is split. Submit in order: every guard part, then every role part. */
  part: number;
  parts: number;
  actions: { actionType: number; data: Hex }[];
  /** executeGuardConfigBatch / executeRoleConfigBatch params: abi.encode((uint8,bytes)[]). */
  executionParams: Hex;
  executionSelector: Hex;
  handlerSelector: Hex;
  operationType: Hex;
  /** Niyam's own estimate of the inner execution gas (decimal string): base + per-action costs, before the margin. */
  estimate: string;
  /** Gas forwarded to the config executor inside the account (decimal string), separate from payment calls. */
  innerGas: string;
  /** Gas limit for the broadcaster's outer transaction (decimal string). */
  outerGas: string;
}

export interface NotEncodable { ruleId: string; reason: string }

/** What is already on the account, so a batch never repeats it. A freshly minted account has none of it. */
export interface AccountState {
  registered?: string[];
  /** selector → whitelisted targets */
  whitelist?: Record<string, string[]>;
  /** role → selectors it already holds */
  grants?: Partial<Record<'OWNER' | 'BROADCASTER', string[]>>;
}

export interface Encoded {
  profile: Profile;
  batches: EncodedBatch[];
  /** Ids of every rule the batches encode: the default proposal plus explicitly ticked weak rules. */
  approved: string[];
  notEncodable: NotEncodable[];
}

export class EncodeRefused extends Error {}

export interface EncodeOptions {
  /** Which account the batches are for. Default 'spend'. */
  profile?: Profile;
  /**
   * Spend: weak payees and contract targets the user ticked. Targets are never in a batch by default, strong or
   * weak: each one is an explicit tick (a granted target can carry ETH out through the contract).
   */
  ticked?: Iterable<string>;
  /** Vault: the narrow payee set, as rule ids. Each must be a payee in the proposal or a ticked weak payee. */
  vaultPayees?: Iterable<string>;
  state?: AccountState;
}

/**
 * Rulebook → guard config batch(es) + role config batch(es) for one account (ARCHITECTURE §2.3, §4.2, §4.4).
 *
 * Guard: REGISTER_FUNCTION(niyamPay()) unless registered, with the profile's supported actions;
 * ADD_TARGET_TO_WHITELIST(niyamPay, payee) per approved payee; on Spend only, per ticked target selector,
 * REGISTER_FUNCTION(signature) then ADD_TARGET_TO_WHITELIST(selector, contract).
 * Role: the profile's grants (constants.ts PROFILES), on niyamPay and each ticked target selector, with the
 * selector as its own handler. Nothing else, ever: no native transfer, no token selector, no system selector,
 * no wallet or role change (§8 invariants 8 and 9).
 *
 * Refuses (throws) when the rulebook is blocked (§9), when a tick names nothing tickable, or when the Vault is
 * given a target. Approved rules that cannot be encoded (a contract payee, an unknown signature) are returned in
 * `notEncodable` and left out of every batch.
 */
export function encodeRulebook(rb: Rulebook, opts: EncodeOptions = {}): Encoded {
  const profile: Profile = opts.profile ?? 'spend';
  const P = PROFILES[profile];
  if (rb.blocked.length) throw new EncodeRefused(`Rulebook is blocked: ${rb.blocked.join(' ')}`);
  const ticked = new Set(opts.ticked ?? []);
  const tickable = new Map([...rb.payees.filter((r) => !r.included), ...rb.targets].map((r) => [r.id, r]));
  for (const id of ticked) if (!tickable.has(id)) throw new EncodeRefused(`Ticked id ${id} is not a weak payee or a contract target in this rulebook.`);
  const payeePool = rb.payees.filter((r) => r.included || ticked.has(r.id));
  let approved: Rule[];
  if (profile === 'vault') {
    if ([...ticked].some((id) => tickable.get(id)?.kind === 'target')) throw new EncodeRefused('The Vault is payees-only: it never allows a contract target.');
    const want = new Set(opts.vaultPayees ?? []);
    for (const id of want) if (!payeePool.some((p) => p.id === id)) throw new EncodeRefused(`Vault payee ${id} is not a proposed or ticked payee.`);
    approved = payeePool.filter((p) => want.has(p.id));
  } else {
    approved = [...payeePool, ...rb.targets.filter((t) => ticked.has(t.id))];
  }

  const st = opts.state ?? {};
  const registered = new Set((st.registered ?? []).map(lc));
  const listed = (sel: string, a: string) => (st.whitelist?.[lc(sel)] ?? st.whitelist?.[sel] ?? []).some((x) => lc(x) === lc(a));
  const held = (role: 'OWNER' | 'BROADCASTER', sel: string) => (st.grants?.[role] ?? []).some((x) => lc(x) === lc(sel));

  const notEncodable: NotEncodable[] = [];
  const guard: { actionType: number; data: Hex; cost: bigint }[] = [];
  const grantSelectors: Hex[] = [];
  const encodedIds: string[] = [];

  const okPayees: Rule[] = [];
  for (const p of approved.filter((r) => r.kind === 'payee')) {
    if (p.subjectKind !== 'eoa') { notEncodable.push({ ruleId: p.id, reason: `Payees must be plain EOAs; this one is ${p.subjectKind ?? 'unknown'} (a niyamPay call to it can end FAILED).` }); continue; }
    okPayees.push(p);
  }
  if (okPayees.length) {
    if (!registered.has(lc(NIYAM_PAY_SELECTOR))) guard.push(register(NIYAM_PAY_SIGNATURE, NIYAM_PAY_OPERATION, P.supported));
    for (const p of okPayees) {
      if (!listed(NIYAM_PAY_SELECTOR, p.subject)) guard.push(whitelist(NIYAM_PAY_SELECTOR, p.subject));
      encodedIds.push(p.id);
    }
    grantSelectors.push(NIYAM_PAY_SELECTOR);
  }

  const bySelector = new Map<string, Rule[]>();
  for (const t of approved.filter((r) => r.kind === 'target')) {
    const sel = lc(t.selector ?? '');
    if (FORBIDDEN_SELECTORS[sel]) throw new EncodeRefused(`Target ${t.id} uses ${FORBIDDEN_SELECTORS[sel]}, which no role may hold.`);
    if (SYSTEM_SELECTORS[sel] || sel === lc(NIYAM_PAY_SELECTOR)) { notEncodable.push({ ruleId: t.id, reason: `Selector ${sel} is the account's own ${SYSTEM_SELECTORS[sel] ?? 'niyamPay'}: granting it would be a gate.` }); continue; }
    if (t.subjectKind === 'eoa') { notEncodable.push({ ruleId: t.id, reason: 'A target must be a contract.' }); continue; }
    if (!registered.has(sel) && !signatureOf(sel)) { notEncodable.push({ ruleId: t.id, reason: `Function signature for ${sel} is unknown, so it cannot be registered (REGISTER_FUNCTION needs the signature).` }); continue; }
    (bySelector.get(sel) ?? bySelector.set(sel, []).get(sel)!).push(t);
  }
  for (const [sel, ts] of bySelector) {
    if (!registered.has(sel)) guard.push(register(signatureOf(sel)!, operationNameOf(sel), P.supported));
    for (const t of ts) { if (!listed(sel, t.subject)) guard.push(whitelist(sel as Hex, t.subject)); encodedIds.push(t.id); }
    grantSelectors.push(sel as Hex);
  }

  const role: { actionType: number; data: Hex; cost: bigint }[] = [];
  for (const sel of grantSelectors) {
    for (const r of ['OWNER', 'BROADCASTER'] as const) {
      const bits = P.grants[r];
      if (bits === undefined || held(r, sel)) continue;
      role.push({
        actionType: RoleConfigActionType.ADD_FUNCTION_TO_ROLE,
        data: encodeAddFunctionToRole(undefined as never, undefined as never, ROLES[r], { functionSelector: sel, grantedActionsBitmap: bits, handlerForSelectors: [sel] }) as Hex,
        cost: GAS.perAction.grant!,
      });
    }
  }

  const batches = [...split('guard', guard), ...split('role', role)];
  return { profile, batches, approved: encodedIds, notEncodable };
}

function register(signature: string, operation: string, supported: number[]) {
  return {
    actionType: GuardConfigActionType.REGISTER_FUNCTION,
    data: encodeRegisterFunction(undefined as never, undefined as never, signature, operation, supported as never) as Hex,
    cost: GAS.perAction.register!,
  };
}
function whitelist(selector: Hex, target: Address | string) {
  return { actionType: GuardConfigActionType.ADD_TARGET_TO_WHITELIST, data: encodeAddTargetToWhitelist(undefined as never, undefined as never, selector, target as Address) as Hex, cost: GAS.perAction.whitelist! };
}

/** Operation name for a registered target selector: unique per selector, and visibly Niyam's. */
export const operationNameOf = (selector: string) => `NIYAM_CALL_${lc(selector).slice(2)}`;

function split(kind: 'guard' | 'role', actions: { actionType: number; data: Hex; cost: bigint }[]): EncodedBatch[] {
  if (!actions.length) return [];
  const groups: (typeof actions)[] = [[]];
  let est = GAS.base;
  for (const a of actions) {
    // Parts are submitted in order (all guard parts, then all role parts), so a REGISTER always lands before
    // the whitelist entries and grants that need it, even when they fall in a later part.
    if (groups.at(-1)!.length && est + a.cost > GAS.maxEstimate) { groups.push([]); est = GAS.base; }
    groups.at(-1)!.push(a); est += a.cost;
  }
  return groups.map((g, i) => {
    const plain = g.map(({ actionType, data }) => ({ actionType, data }));
    const estimate = g.reduce((s, a) => s + a.cost, GAS.base);
    const inner = estimate * GAS.margin / 2n > GAS.innerConfigFloor ? estimate * GAS.margin / 2n : GAS.innerConfigFloor;
    return {
      kind, part: i + 1, parts: groups.length, actions: plain,
      executionParams: (kind === 'guard' ? guardConfigBatchExecutionParams : roleConfigBatchExecutionParams)(undefined as never, undefined as never, plain as never) as Hex,
      executionSelector: kind === 'guard' ? GC.GUARD_CONFIG_BATCH_EXECUTE_SELECTOR : RBAC.ROLE_CONFIG_BATCH_EXECUTE_SELECTOR,
      handlerSelector: kind === 'guard' ? GC.GUARD_CONFIG_BATCH_META_SELECTOR : RBAC.ROLE_CONFIG_BATCH_META_SELECTOR,
      operationType: kind === 'guard' ? GC_OPS.CONTROLLER_CONFIG_BATCH : RBAC_OPS.ROLE_CONFIG_BATCH,
      estimate: estimate.toString(), innerGas: inner.toString(), outerGas: (inner + GAS.outerOverhead).toString(),
    } satisfies EncodedBatch;
  });
}

/** Used only by tests that tamper with a batch: re-encode arbitrary actions the way the SDK does. */
export const encodeActions = (actions: { actionType: number; data: Hex }[]) =>
  encodeAbiParameters(parseAbiParameters('(uint8 actionType, bytes data)[]'), [actions]);
