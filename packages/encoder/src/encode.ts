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
  FORBIDDEN_SELECTORS, GAS, GC, GC_OPS, GRANTS, GuardConfigActionType, NIYAM_PAY_OPERATION, NIYAM_PAY_SELECTOR, NIYAM_PAY_SIGNATURE,
  RBAC, RBAC_OPS, ROLES, RoleConfigActionType, SUPPORTED_ACTIONS, SYSTEM_SELECTORS, lc,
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
  batches: EncodedBatch[];
  /** Ids of every rule the batches encode: the default proposal plus explicitly ticked weak rules. */
  approved: string[];
  notEncodable: NotEncodable[];
}

export class EncodeRefused extends Error {}

/**
 * Rulebook → guard config batch(es) + role config batch(es) (ARCHITECTURE §4.2, §4.4).
 *
 * Guard: REGISTER_FUNCTION(niyamPay()) unless registered; ADD_TARGET_TO_WHITELIST(niyamPay, payee) per approved
 * payee; per approved target selector, REGISTER_FUNCTION(signature) unless registered, then
 * ADD_TARGET_TO_WHITELIST(selector, contract).
 * Role: OWNER gets SIGN_META_REQUEST_AND_APPROVE and BROADCASTER EXECUTE_META_REQUEST_AND_APPROVE on niyamPay and
 * each approved target selector, handler = the selector itself. Nothing else, ever: no native transfer, no token
 * selector, no system selector, no wallet or role change (§8 invariants 8 and 9).
 *
 * Refuses (throws) when the rulebook is blocked by a coverage gap (§9), or when a ticked id is not a weak rule.
 * Rules that are approved but cannot be encoded (a contract payee, an unknown signature) are returned in
 * `notEncodable` and left out of every batch.
 */
export function encodeRulebook(rb: Rulebook, opts: { ticked?: Iterable<string>; state?: AccountState } = {}): Encoded {
  if (rb.blocked.length) throw new EncodeRefused(`Rulebook is blocked: ${rb.blocked.join(' ')}`);
  const ticked = new Set(opts.ticked ?? []);
  const weak = new Map([...rb.payees, ...rb.targets].filter((r) => !r.included).map((r) => [r.id, r]));
  for (const id of ticked) if (!weak.has(id)) throw new EncodeRefused(`Ticked id ${id} is not a weak payee or target in this rulebook.`);

  const approved = [...rb.payees, ...rb.targets].filter((r) => r.included || ticked.has(r.id));
  const st = opts.state ?? {};
  const registered = new Set((st.registered ?? []).map(lc));
  const listed = (sel: string, a: string) => (st.whitelist?.[lc(sel)] ?? st.whitelist?.[sel] ?? []).some((x) => lc(x) === lc(a));
  const held = (role: 'OWNER' | 'BROADCASTER', sel: string) => (st.grants?.[role] ?? []).some((x) => lc(x) === lc(sel));

  const notEncodable: NotEncodable[] = [];
  const guard: { actionType: number; data: Hex; cost: bigint }[] = [];
  const grantSelectors: Hex[] = [];
  const encodedIds: string[] = [];

  const payees = approved.filter((r) => r.kind === 'payee');
  const okPayees: Rule[] = [];
  for (const p of payees) {
    if (p.subjectKind !== 'eoa') { notEncodable.push({ ruleId: p.id, reason: `Payees must be plain EOAs; this one is ${p.subjectKind ?? 'unknown'} (a niyamPay call to it can end FAILED).` }); continue; }
    okPayees.push(p);
  }
  if (okPayees.length) {
    if (!registered.has(lc(NIYAM_PAY_SELECTOR))) guard.push(register(NIYAM_PAY_SIGNATURE, NIYAM_PAY_OPERATION));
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
    if (!registered.has(sel) && !signatureOf(sel)) { notEncodable.push({ ruleId: t.id, reason: `Function signature for ${sel} is unknown, so it cannot be registered (REGISTER_FUNCTION needs the signature).` }); continue; }
    (bySelector.get(sel) ?? bySelector.set(sel, []).get(sel)!).push(t);
  }
  for (const [sel, ts] of bySelector) {
    if (!registered.has(sel)) guard.push(register(signatureOf(sel)!, operationNameOf(sel)));
    for (const t of ts) { if (!listed(sel, t.subject)) guard.push(whitelist(sel as Hex, t.subject)); encodedIds.push(t.id); }
    grantSelectors.push(sel as Hex);
  }

  const role: { actionType: number; data: Hex; cost: bigint }[] = [];
  for (const sel of grantSelectors) {
    for (const r of ['OWNER', 'BROADCASTER'] as const) {
      if (held(r, sel)) continue;
      role.push({
        actionType: RoleConfigActionType.ADD_FUNCTION_TO_ROLE,
        data: encodeAddFunctionToRole(undefined as never, undefined as never, ROLES[r], { functionSelector: sel, grantedActionsBitmap: 1 << GRANTS[r], handlerForSelectors: [sel] }) as Hex,
        cost: GAS.perAction.grant!,
      });
    }
  }

  const batches = [...split('guard', guard), ...split('role', role)];
  return { batches, approved: encodedIds, notEncodable };
}

function register(signature: string, operation: string) {
  return {
    actionType: GuardConfigActionType.REGISTER_FUNCTION,
    data: encodeRegisterFunction(undefined as never, undefined as never, signature, operation, [...SUPPORTED_ACTIONS]) as Hex,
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
    // A REGISTER must travel with the whitelist entries after it only if they share a part; a role grant needs its
    // selector registered, which the guard parts (submitted first) guarantee.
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
      innerGas: inner.toString(), outerGas: (inner + GAS.outerOverhead).toString(),
    } satisfies EncodedBatch;
  });
}

/** Used only by tests that tamper with a batch: re-encode arbitrary actions the way the SDK does. */
export const encodeActions = (actions: { actionType: number; data: Hex }[]) =>
  encodeAbiParameters(parseAbiParameters('(uint8 actionType, bytes data)[]'), [actions]);
