import { decodeAbiParameters, parseAbiParameters, toFunctionSelector, type Hex } from 'viem';
import type { Hazard, Rule, Rulebook } from '@niyam/author';
import type { Encoded, EncodedBatch } from './encode';
import { operationNameOf } from './encode';
import {
  FORBIDDEN_SELECTORS, GC, GC_OPS, PROFILES, GuardConfigActionType, NIYAM_PAY_OPERATION, NIYAM_PAY_SELECTOR, NIYAM_PAY_SIGNATURE,
  RBAC, RBAC_OPS, ROLES, RoleConfigActionType, SYSTEM_SELECTORS, TX_ACTION_NAMES, lc,
} from './constants';
import { nameOf, signatureOf } from './signatures';

/**
 * One line of the review screen. Every field is read back from the batch calldata, never from the rulebook:
 * the rulebook is used only to explain a line (evidence, hazards), and a line it cannot explain refuses the batch.
 */
export type ReviewItem =
  | { batch: string; index: number; kind: 'register'; selector: Hex; signature: string; operation: string; actions: string[] }
  | { batch: string; index: number; kind: 'whitelist'; selector: Hex; target: Hex; ruleId: string }
  | { batch: string; index: number; kind: 'grant'; role: 'OWNER' | 'BROADCASTER'; selector: Hex; actions: string[]; handlers: Hex[] };

export interface ReviewBatch {
  id: string;
  kind: 'guard' | 'role';
  part: number;
  parts: number;
  executionSelector: Hex;
  handlerSelector: Hex;
  operationType: Hex;
  innerGas: string;
  outerGas: string;
  items: ReviewItem[];
}

export interface Review {
  profile: 'vault' | 'spend';
  /** True when a contract target is in the batches: the target caveat must be shown beside it. */
  hasTargets: boolean;
  /** False if any action in any batch could not be explained: the batches must not be offered (§8 invariant 4). */
  offerable: boolean;
  refusals: string[];
  batches: ReviewBatch[];
  /** Plain-language sentence per item, keyed `${batch}#${index}`. */
  sentences: Record<string, string>;
  /** Look-alike hazards touching a whitelisted address, keyed by lowercased address. */
  hazardsFor: Record<string, Hazard[]>;
  /** Selectors granted to any role, read back from the role batches. */
  grantedSelectors: Hex[];
  /** True when the read-back grants hold none of the forbidden selectors. Checked, not assumed. */
  noForbiddenGrant: boolean;
}

const decodeActions = (params: Hex) =>
  decodeAbiParameters(parseAbiParameters('(uint8 actionType, bytes data)[]'), params)[0] as readonly { actionType: number; data: Hex }[];

/**
 * Decode every batch and explain every action against the rulebook and the approved rule ids. Anything outside
 * the three action shapes Niyam encodes, any forbidden or system selector, any address that is not an approved
 * rule's subject, any role other than OWNER/BROADCASTER, any grant other than the exact sign/execute bit: refused.
 */
export function reviewBatches(enc: Encoded, rb: Rulebook): Review {
  const refusals: string[] = [];
  const refuse = (m: string) => refusals.push(m);
  const P = PROFILES[enc.profile];
  if (!P) return { profile: enc.profile, hasTargets: false, offerable: false, refusals: [`Unknown account profile ${String(enc.profile)}.`], batches: [], sentences: {}, hazardsFor: {}, grantedSelectors: [], noForbiddenGrant: false };
  const supportedNames = P.supported.map((x) => TX_ACTION_NAMES[x]!).join(' + ');
  const rules = new Map<string, Rule>([...rb.payees, ...rb.targets].map((r) => [r.id, r]));
  const approved = new Set(enc.approved);
  const approvedRules = [...approved].map((id) => rules.get(id)).filter((r): r is Rule => !!r);
  if (approvedRules.length !== approved.size) refuse('An approved id does not name a rule in this rulebook.');
  const approvedSelectors = new Set<string>([
    ...(approvedRules.some((r) => r.kind === 'payee') ? [lc(NIYAM_PAY_SELECTOR)] : []),
    ...approvedRules.filter((r) => r.kind === 'target').map((r) => lc(r.selector!)),
  ]);
  const ruleFor = (sel: string, target: string) => approvedRules.find((r) =>
    lc(r.subject) === lc(target) && (sel === lc(NIYAM_PAY_SELECTOR) ? r.kind === 'payee' : r.kind === 'target' && lc(r.selector!) === sel));

  const batches: ReviewBatch[] = [];
  const sentences: Record<string, string> = {};
  const granted = new Set<string>();
  const whitelisted = new Set<string>();

  for (const b of enc.batches) {
    const id = `${b.kind}-${b.part}`;
    checkEnvelope(b, refuse);
    let actions: readonly { actionType: number; data: Hex }[] = [];
    try { actions = decodeActions(b.executionParams); } catch { refuse(`${id}: execution params do not decode.`); }
    if (actions.length !== b.actions.length || actions.some((a, i) => a.actionType !== b.actions[i]!.actionType || lc(a.data) !== lc(b.actions[i]!.data))) {
      refuse(`${id}: execution params differ from the listed actions.`);
    }
    const items: ReviewItem[] = [];
    actions.forEach((a, index) => {
      const key = `${id}#${index}`;
      const fail = (m: string) => refuse(`${key}: ${m}`);
      if (b.kind === 'guard' && a.actionType === GuardConfigActionType.REGISTER_FUNCTION) {
        const [signature, operation, acts] = decodeAbiParameters(parseAbiParameters('string, string, uint8[]'), a.data) as [string, string, readonly number[]];
        const selector = lc(toFunctionSelector(signature)) as Hex;
        const actionNames = acts.map((x) => TX_ACTION_NAMES[x] ?? `action ${x}`);
        if (!approvedSelectors.has(selector)) fail(`registers ${signature}, which no approved rule needs.`);
        if (selector === lc(NIYAM_PAY_SELECTOR) ? signature !== NIYAM_PAY_SIGNATURE || operation !== NIYAM_PAY_OPERATION : signatureOf(selector) !== signature || operation !== operationNameOf(selector)) fail(`registration of ${signature} is not in Niyam's form.`);
        if (FORBIDDEN_SELECTORS[selector] || SYSTEM_SELECTORS[selector]) fail(`registers a forbidden or system selector ${selector}.`);
        if (acts.length !== P.supported.length || acts.some((x, i) => x !== P.supported[i])) fail(`supported actions [${actionNames.join(', ')}] are not exactly ${supportedNames} for the ${enc.profile} account.`);
        items.push({ batch: id, index, kind: 'register', selector, signature, operation, actions: actionNames });
        const how = enc.profile === 'vault' ? 'requested by the owner, approved by the owner after the time lock, cancellable by the owner' : 'signed by the owner and submitted by the broadcaster, with no wait';
        sentences[key] = selector === lc(NIYAM_PAY_SELECTOR)
          ? `Register niyamPay() — the only way this account pays ETH — ${how}.`
          : `Register ${nameOf(signature)} (${selector}) so the account can call it, ${how}.`;
      } else if (b.kind === 'guard' && a.actionType === GuardConfigActionType.ADD_TARGET_TO_WHITELIST) {
        const [sel, target] = decodeAbiParameters(parseAbiParameters('bytes4, address'), a.data) as [Hex, Hex];
        const selector = lc(sel) as Hex;
        const r = ruleFor(selector, target);
        if (!r) fail(`whitelists ${target} under ${selector}, which is not an approved rule.`);
        if (FORBIDDEN_SELECTORS[selector] || SYSTEM_SELECTORS[selector]) fail(`whitelists under a forbidden or system selector ${selector}.`);
        whitelisted.add(lc(target));
        items.push({ batch: id, index, kind: 'whitelist', selector, target, ruleId: r?.id ?? '' });
        sentences[key] = selector === lc(NIYAM_PAY_SELECTOR)
          ? `Allow ETH payments to ${target}.`
          : `Allow calls to ${nameOf(signatureOf(selector) ?? selector)} (${selector}) on contract ${target}.`;
      } else if (b.kind === 'role' && a.actionType === RoleConfigActionType.ADD_FUNCTION_TO_ROLE) {
        const [roleHash, perm] = decodeAbiParameters(parseAbiParameters('bytes32, (bytes4, uint16, bytes4[])'), a.data) as [Hex, readonly [Hex, number, readonly Hex[]]];
        const role = (Object.entries(ROLES).find(([, h]) => lc(h) === lc(roleHash))?.[0]) as 'OWNER' | 'BROADCASTER' | 'RECOVERY' | undefined;
        const selector = lc(perm[0]) as Hex;
        const bits = Number(perm[1]);
        const actions = Object.keys(TX_ACTION_NAMES).map(Number).filter((x) => bits & (1 << x)).map((x) => TX_ACTION_NAMES[x]!);
        const handlers = perm[2].map((h) => lc(h) as Hex);
        if (role !== 'OWNER' && role !== 'BROADCASTER') { fail(`grants to role ${role ?? roleHash}, not OWNER or BROADCASTER.`); return; }
        if (FORBIDDEN_SELECTORS[selector]) fail(`grants ${FORBIDDEN_SELECTORS[selector]}.`);
        if (SYSTEM_SELECTORS[selector]) fail(`grants the account's own ${SYSTEM_SELECTORS[selector]} (a gate).`);
        if (!approvedSelectors.has(selector)) fail(`grants ${selector}, which no approved rule needs.`);
        const want = P.grants[role];
        if (want === undefined) fail(`grants ${role} on the ${enc.profile} account, which gets no grant there.`);
        else if (bits !== want) fail(`grants ${role} [${actions.join(', ')}], not exactly what the ${enc.profile} account needs.`);
        if (handlers.length !== 1 || handlers[0] !== selector) fail(`handler list [${handlers.join(', ')}] is not the selector itself.`);
        granted.add(selector);
        items.push({ batch: id, index, kind: 'grant', role, selector, actions, handlers });
        const what = selector === lc(NIYAM_PAY_SELECTOR) ? 'niyamPay (ETH payments to the listed payees)' : `${nameOf(signatureOf(selector) ?? selector)} (${selector})`;
        sentences[key] = enc.profile === 'vault'
          ? `The owner may request ${what}, approve it once the one-day time lock has passed, and cancel it while it waits.`
          : role === 'OWNER' ? `The owner may sign ${what}.` : `The broadcaster may submit ${what} that the owner signed.`;
      } else {
        fail(`action type ${a.actionType} in a ${b.kind} batch is not one Niyam encodes (register, whitelist, grant).`);
      }
    });
    batches.push({ id, kind: b.kind, part: b.part, parts: b.parts, executionSelector: b.executionSelector, handlerSelector: b.handlerSelector, operationType: b.operationType, innerGas: b.innerGas, outerGas: b.outerGas, items });
  }

  // Every approved rule must be fully in the batches: whitelisted, and its selector granted to both roles.
  for (const r of approvedRules) {
    const sel = r.kind === 'payee' ? lc(NIYAM_PAY_SELECTOR) : lc(r.selector!);
    if (!whitelisted.has(lc(r.subject))) refuse(`Approved rule ${r.id} is not whitelisted by any batch.`);
    const roles = batches.flatMap((b) => b.items).filter((i) => i.kind === 'grant' && i.selector === sel).map((i) => (i as { role: string }).role);
    const need = (Object.keys(P.grants) as ('OWNER' | 'BROADCASTER')[]);
    if (!need.every((x) => roles.includes(x))) refuse(`Approved rule ${r.id}: ${sel} is not granted to ${need.join(' and ')}.`);
  }

  const hazardsFor: Record<string, Hazard[]> = {};
  for (const a of whitelisted) {
    const hs = rb.hazards.filter((z) => lc(z.a) === a || lc(z.b) === a);
    if (hs.length) hazardsFor[a] = hs;
  }
  const grantedSelectors = [...granted] as Hex[];
  const noForbiddenGrant = grantedSelectors.every((s) => !FORBIDDEN_SELECTORS[s] && !SYSTEM_SELECTORS[s]);
  const hasTargets = batches.some((b) => b.items.some((i) => i.kind === 'whitelist' && i.selector !== lc(NIYAM_PAY_SELECTOR)));
  return { profile: enc.profile, hasTargets, offerable: refusals.length === 0 && noForbiddenGrant, refusals, batches, sentences, hazardsFor, grantedSelectors, noForbiddenGrant };
}

function checkEnvelope(b: EncodedBatch, refuse: (m: string) => void) {
  const want = b.kind === 'guard'
    ? [GC.GUARD_CONFIG_BATCH_EXECUTE_SELECTOR, GC.GUARD_CONFIG_BATCH_META_SELECTOR, GC_OPS.CONTROLLER_CONFIG_BATCH]
    : [RBAC.ROLE_CONFIG_BATCH_EXECUTE_SELECTOR, RBAC.ROLE_CONFIG_BATCH_META_SELECTOR, RBAC_OPS.ROLE_CONFIG_BATCH];
  if (lc(b.executionSelector) !== lc(want[0]!) || lc(b.handlerSelector) !== lc(want[1]!) || lc(b.operationType) !== lc(want[2]!)) {
    refuse(`${b.kind}-${b.part}: the batch is not addressed to the account's own ${b.kind} config executor.`);
  }
}
