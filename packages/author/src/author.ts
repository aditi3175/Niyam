/**
 * author — turns a History into a proposed Rulebook (ARCHITECTURE §5). Deterministic: every count, date and
 * amount is computed here. The model (claude.ts) may only replace `rationale` text and add counterparty labels.
 *
 * Scope (docs/ENFORCEMENT_FINDINGS.md): Niyam enforces native-ETH payments to EOA payees through niyamPay(),
 * plus contract targets per selector. Token approvals and ERC-20 activity are RISKS, never rules. Caps are
 * advisory flags only.
 */
import type { Address, Hex } from '@niyam/config';
import { VAULT_MIN_TIMELOCK_SEC } from '@niyam/config';
import type { History, Transfer, Call, AccountKind } from '@niyam/reader';
import { findLookalikePairs, HIGH_SEVERITY_CHARS } from './lookalike';
import type { CounterpartyInfo, Hazard, Risk, Rule, Rulebook, Shape } from './types';

/** Selectors Niyam never proposes as targets: granting them would step around the recipient list (§8 inv. 9). */
export const FORBIDDEN_SELECTORS: Record<string, string> = {
  '0xa9059cbb': 'transfer(address,uint256)',
  '0x23b872dd': 'transferFrom(address,address,uint256)',
  '0x095ea7b3': 'approve(address,uint256)',
  '0x39509351': 'increaseAllowance(address,uint256)',
  '0xd505accf': 'permit(...)',
  '0xa22cb465': 'setApprovalForAll(address,bool)',
  '0x87517c45': 'Permit2 approve(address,address,uint160,uint48)',
};

export const STALE_APPROVAL_SEC = 180 * 86_400;
const DAY = 86_400;
const lc = (a: string) => a.toLowerCase();

export interface AuthorOptions {
  /** "Now", for staleness. Default: the latest timestamp in the history (keeps fixtures deterministic). */
  now?: number;
}

export function authorRulebook(h: History, opts: AuthorOptions = {}): Rulebook {
  const subject = h.subject;
  const kindOf = (a: Address): AccountKind => h.counterparties[a] ?? 'contract';
  const latestTs = Math.max(0, ...h.transfers.map((t) => t.timestamp), ...h.calls.map((c) => c.timestamp), ...h.approvals.map((a) => a.lastApprovalTime));
  const now = opts.now ?? latestTs;

  // ── roles: how each address appears (feeds hazards and the counterparty list) ─────────────────
  const roles = new Map<string, Set<string>>();
  const interactions = new Map<string, number>();
  const role = (a: Address, r: string) => {
    if (lc(a) === lc(subject)) return;
    (roles.get(lc(a)) ?? roles.set(lc(a), new Set()).get(lc(a))!).add(r);
    interactions.set(lc(a), (interactions.get(lc(a)) ?? 0) + 1);
  };
  for (const t of h.transfers) {
    const other = t.direction === 'out' ? t.to : t.from;
    if (t.direction === 'self') continue;
    if (t.kind === 'native') role(other, t.direction === 'out' ? 'paid in ETH' : 'sent ETH to the subject');
    else if (t.value === '0') role(other, t.direction === 'in' ? 'sent a zero-value token transfer' : t.initiatedBySubject ? 'received a zero-value token transfer' : 'received a zero-value token transfer the subject did not sign');
    else role(other, t.direction === 'out' ? (t.initiatedBySubject ? 'received tokens from the subject' : 'received a token transfer from the subject address that the subject did not sign') : 'sent tokens to the subject');
  }
  for (const c of h.calls) role(c.to, 'called by the subject');
  for (const a of h.approvals) role(a.spender, 'holds a token allowance');

  // ── hazards: run BEFORE payee inclusion (§9) ───────────────────────────────────────────────────
  const hazardAddrs = new Set<string>();
  const addressOf = new Map<string, Address>();
  for (const t of h.transfers) for (const a of [t.from, t.to]) addressOf.set(lc(a), a);
  for (const c of h.calls) addressOf.set(lc(c.to), c.to);
  for (const a of h.approvals) addressOf.set(lc(a.spender), a.spender);
  addressOf.delete(lc(subject));
  const hazards: Hazard[] = findLookalikePairs(addressOf.values()).map(({ a, b, prefix, suffix }) => {
    hazardAddrs.add(lc(a)); hazardAddrs.add(lc(b));
    return {
      a, b, sharedPrefix: prefix, sharedSuffix: suffix,
      severity: prefix + suffix >= HIGH_SEVERITY_CHARS ? 'high' : 'low',
      roles: { [a]: [...(roles.get(lc(a)) ?? [])], [b]: [...(roles.get(lc(b)) ?? [])] },
    } satisfies Hazard;
  }).sort((x, y) => (x.severity === y.severity ? y.sharedPrefix + y.sharedSuffix - (x.sharedPrefix + x.sharedSuffix) : x.severity === 'high' ? -1 : 1));
  const partnerOf = (a: Address) => hazards.filter((z) => lc(z.a) === lc(a) || lc(z.b) === lc(a)).map((z) => (lc(z.a) === lc(a) ? z.b : z.a));

  // ── payees: EOAs paid in ETH ≥ 2 times by the subject ─────────────────────────────────────────
  const nativeOut = h.transfers.filter((t) => t.kind === 'native' && t.direction === 'out' && t.initiatedBySubject && BigInt(t.value) > 0n);
  const byRecipient = group(nativeOut, (t) => lc(t.to));
  const payees: Rule[] = [];
  const risks: Risk[] = [];
  let paidOnce = 0;
  for (const [, ts] of byRecipient) {
    const to = ts[0]!.to;
    const k = kindOf(to);
    if (k === 'contract') {
      risks.push({ id: `risk:native-to-contract:${lc(to)}`, kind: 'native-to-contract', subject: to, evidence: evidence(ts), detail: 'ETH sent to a contract. Payees must be EOAs in this build: a contract payee can end in a FAILED record.' });
      continue;
    }
    if (ts.length < 2) { paidOnce++; continue; } // §5.3: never add a payee seen once
    const reasons: string[] = [];
    if (hazardAddrs.has(lc(to))) reasons.push(`In a look-alike pair with ${partnerOf(to).join(', ')}.`);
    if (k === 'delegated-eoa') reasons.push('EIP-7702-delegated account: it runs code, so a niyamPay call to it can fail.');
    const strong = reasons.length === 0;
    payees.push(rule('payee', to, k, ts, strong, reasons));
  }

  // ── targets: contracts the subject called, per selector ───────────────────────────────────────
  const targets: Rule[] = [];
  const okCalls = h.calls.filter((c) => c.success);
  for (const [, cs] of group(okCalls, (c) => `${lc(c.to)}:${c.selector}`)) {
    const c0 = cs[0]!;
    if (c0.selector === '0x') continue; // plain ETH to a contract: already a native-to-contract risk
    const forbidden = FORBIDDEN_SELECTORS[c0.selector];
    if (forbidden) {
      risks.push({ id: `risk:token-call:${lc(c0.to)}:${c0.selector}`, kind: 'token-call', subject: c0.to, evidence: evidence(cs), detail: `${forbidden} — never granted to a role: the guard does not read its recipient or spender.` });
      continue;
    }
    const reasons: string[] = [];
    if (cs.length < 2) reasons.push('Called once: needs an explicit tick (§8 invariant 3).');
    if (hazardAddrs.has(lc(c0.to))) reasons.push(`In a look-alike pair with ${partnerOf(c0.to).join(', ')}.`);
    targets.push(rule('target', c0.to, kindOf(c0.to), cs, reasons.length === 0, reasons, c0.selector));
  }

  // ── risks: ERC-20 outflows and approvals (shown, never enforced) ──────────────────────────────
  const erc20Out = h.transfers.filter((t) => t.kind === 'erc20' && t.direction === 'out' && t.initiatedBySubject && BigInt(t.value) > 0n);
  for (const [, ts] of group(erc20Out, (t) => `${lc(t.token!)}:${lc(t.to)}`)) {
    const t0 = ts[0]!;
    risks.push({ id: `risk:erc20:${lc(t0.token!)}:${lc(t0.to)}`, kind: 'erc20-outflow', subject: t0.to, token: t0.token, tokenSymbol: t0.tokenSymbol, evidence: evidence(ts),
      detail: 'Token payments are not enforced on-chain: the Bloxchain guard does not read ERC-20 recipients.' });
  }
  const revokes: Rule[] = [];
  for (const a of h.approvals) {
    const pulled = h.transfers.filter((t) => t.kind === 'erc20' && t.direction === 'out' && !t.initiatedBySubject && t.token && lc(t.token) === lc(a.token) && BigInt(t.value) > 0n && t.timestamp >= a.lastApprovalTime);
    const lastUse = Math.max(a.lastApprovalTime, ...pulled.map((t) => t.timestamp));
    const stale = now - lastUse > STALE_APPROVAL_SEC;
    const ev = { occurrences: 1 + pulled.length, firstSeen: a.lastApprovalTime, lastSeen: lastUse, totalValue: a.allowance, sampleTxs: [a.lastApprovalTx, ...pulled.slice(-2).map((t) => t.hash)] };
    risks.push({ id: `risk:approval:${lc(a.token)}:${lc(a.spender)}`, kind: 'approval', subject: a.spender, token: a.token, tokenSymbol: a.tokenSymbol, allowance: a.allowance,
      unlimited: a.unlimited, stale, evidence: ev, detail: `${a.unlimited ? 'Unlimited' : 'Live'} allowance${stale ? ', unused for over 180 days' : ''}. Not enforceable by the guard; revoke from your own wallet.` });
    if (a.unlimited || stale) {
      const reasons = [a.unlimited ? 'Unlimited allowance.' : '', stale ? 'No use in over 180 days.' : ''].filter(Boolean);
      revokes.push({ id: `revoke:${lc(a.token)}:${lc(a.spender)}`, kind: 'revoke', subject: a.spender, subjectKind: kindOf(a.spender), token: a.token, evidence: ev,
        confidence: 'strong', included: false, reasons: [...reasons, 'Proposed, not silently removed: tick to include (§5.2).'], rationale: '', rationaleSource: 'template' });
    }
  }

  // ── advisory: cap (watcher flag only) and the Vault time lock ─────────────────────────────────
  const advisory: Rule[] = [];
  if (nativeOut.length) {
    const p90 = percentile(nativeOut.map((t) => BigInt(t.value)), 0.9);
    advisory.push({ id: 'cap:p90', kind: 'cap', subject, evidence: { ...evidence(nativeOut), totalValue: p90.toString() }, confidence: nativeOut.length >= 5 ? 'strong' : 'weak', included: false,
      reasons: ['Advisory only: there is no on-chain amount cap. The watcher flags a payment above this; the Spend balance is the hard limit.', ...(nativeOut.length < 5 ? ['Fewer than five outbound payments to base it on.'] : [])],
      rationale: '', rationaleSource: 'template' });
  }
  advisory.push({ id: 'timelock:vault', kind: 'timelock', subject, evidence: { occurrences: 0, firstSeen: 0, lastSeen: 0, totalValue: String(VAULT_MIN_TIMELOCK_SEC), sampleTxs: [] }, confidence: 'strong', included: false,
    reasons: ['The protocol minimum. It delays Vault payments only; rule changes are immediate (two keys).'], rationale: '', rationaleSource: 'template' });

  // ── shape ─────────────────────────────────────────────────────────────────────────────────────
  const shape = suggestShape(h, nativeOut, now);

  // ── counterparties ────────────────────────────────────────────────────────────────────────────
  const counterparties: CounterpartyInfo[] = [...roles.entries()].map(([a, r]) => {
    const addr = addressOf.get(a) ?? (a as Address);
    return { address: addr, kind: kindOf(addr), interactions: interactions.get(a) ?? 0, roles: [...r] };
  }).sort((x, y) => y.interactions - x.interactions);

  const blocked: string[] = [];
  if (!h.coverage.complete) blocked.push(`History coverage is incomplete (${h.coverage.gaps.length} gap${h.coverage.gaps.length === 1 ? '' : 's'}). No batch can be generated until it is complete.`);

  const rb: Rulebook = {
    version: 1, subject, network: h.network, chainId: h.chainId, tipBlock: h.tipBlock, generatedAt: new Date().toISOString(), coverage: h.coverage, blocked,
    payees: payees.sort(byOcc), targets: targets.sort(byOcc), advisory, revokes, risks, hazards, shape, counterparties,
    stats: { paidOnce, transfers: h.transfers.length, calls: h.calls.length, approvals: h.approvals.length },
    model: { used: false, note: 'Rationales are templates; counterparties are unlabelled.' },
  };
  for (const r of allRules(rb)) r.rationale = templateRationale(r);
  assertInvariants(rb, h);
  return rb;

  function rule(kind: 'payee' | 'target', subjectAddr: Address, k: AccountKind, items: (Transfer | Call)[], strong: boolean, reasons: string[], selector?: Hex): Rule {
    const ev = evidence(items);
    const ok = strong && ev.occurrences >= 2;
    return { id: `${kind}:${lc(subjectAddr)}${selector ? `:${selector}` : ''}`, kind, subject: subjectAddr, subjectKind: k, selector, evidence: ev,
      confidence: ok ? 'strong' : 'weak', included: ok, reasons, rationale: '', rationaleSource: 'template' };
  }
}

export const allRules = (rb: Rulebook): Rule[] => [...rb.payees, ...rb.targets, ...rb.advisory, ...rb.revokes];

function evidence(items: { timestamp: number; hash: Hex; value?: string }[]): Rule['evidence'] {
  const sorted = [...items].sort((a, b) => a.timestamp - b.timestamp);
  const total = items.reduce((s, i) => s + BigInt(i.value ?? '0'), 0n);
  return { occurrences: items.length, firstSeen: sorted[0]?.timestamp ?? 0, lastSeen: sorted.at(-1)?.timestamp ?? 0, totalValue: total.toString(), sampleTxs: sorted.slice(-3).map((i) => i.hash) };
}

function group<T>(xs: T[], key: (x: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const x of xs) (m.get(key(x)) ?? m.set(key(x), []).get(key(x))!).push(x);
  return m;
}

const byOcc = (a: Rule, b: Rule) => Number(b.included) - Number(a.included) || b.evidence.occurrences - a.evidence.occurrences || b.evidence.lastSeen - a.evidence.lastSeen;

/** Nearest-rank percentile on bigints. */
export function percentile(xs: bigint[], p: number): bigint {
  const s = [...xs].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return s[Math.max(0, Math.ceil(p * s.length) - 1)] ?? 0n;
}

/**
 * Spend float = the median ETH outflow per active 30-day window over the last 12 months of activity,
 * capped at the balance. Proposal only; the user moves their own funds.
 */
function suggestShape(h: History, nativeOut: Transfer[], now: number): Shape {
  const balance = BigInt(h.balanceWei);
  const recent = nativeOut.filter((t) => now - t.timestamp <= 365 * DAY);
  const windows = new Map<number, bigint>();
  for (const t of recent) {
    const w = Math.floor((now - t.timestamp) / (30 * DAY));
    windows.set(w, (windows.get(w) ?? 0n) + BigInt(t.value));
  }
  const vals = [...windows.values()];
  const median = vals.length ? percentile(vals, 0.5) : 0n;
  const spend = median > balance ? balance : median;
  return {
    balanceWei: balance.toString(), spendFloatWei: spend.toString(), vaultWei: (balance - spend).toString(), vaultTimeLockSec: VAULT_MIN_TIMELOCK_SEC,
    basis: vals.length
      ? `Median ETH outflow across ${vals.length} active 30-day window${vals.length === 1 ? '' : 's'} in the last year, capped at the balance.`
      : 'No ETH outflows in the last year: keep the Spend float small.',
  };
}

export function templateRationale(r: Rule): string {
  const n = r.evidence.occurrences;
  const d = (s: number) => (s ? new Date(s * 1000).toISOString().slice(0, 10) : 'unknown');
  switch (r.kind) {
    case 'payee': return r.confidence === 'strong'
      ? `Paid in ETH ${n} times between ${d(r.evidence.firstSeen)} and ${d(r.evidence.lastSeen)}; an EOA.`
      : `Paid ${n} times, but held back: ${r.reasons.join(' ')}`;
    case 'target': return r.confidence === 'strong'
      ? `Called successfully ${n} times with this function, last on ${d(r.evidence.lastSeen)}.`
      : `Held back: ${r.reasons.join(' ')}`;
    case 'cap': return 'Advisory flag at the 90th percentile of past ETH payments; not enforced on-chain.';
    case 'timelock': return 'Vault payments wait one day, the protocol minimum.';
    case 'revoke': return `Proposed for revocation: ${r.reasons.filter((x) => !x.startsWith('Proposed')).join(' ')}`;
    default: return '';
  }
}

/**
 * ARCHITECTURE §5.3 and §8 invariants 2, 3 and 9. Throws: a rulebook that breaks one is never returned.
 */
export function assertInvariants(rb: Rulebook, h: History): void {
  const known = new Set<string>([lc(h.subject)]);
  for (const t of h.transfers) { known.add(lc(t.from)); known.add(lc(t.to)); if (t.token) known.add(lc(t.token)); }
  for (const c of h.calls) known.add(lc(c.to));
  for (const a of h.approvals) { known.add(lc(a.spender)); known.add(lc(a.token)); }
  const fail = (m: string) => { throw new Error(`author invariant violated: ${m}`); };
  const addrs: string[] = [
    ...allRules(rb).flatMap((r) => [r.subject, ...(r.token ? [r.token] : [])]),
    ...rb.risks.flatMap((r) => [r.subject, ...(r.token ? [r.token] : [])]),
    ...rb.hazards.flatMap((z) => [z.a, z.b]),
  ];
  for (const a of addrs) if (!known.has(lc(a))) fail(`${a} is not in the subject's own history (§8 inv. 2)`);
  const hazard = new Set(rb.hazards.flatMap((z) => [lc(z.a), lc(z.b)]));
  for (const r of [...rb.payees, ...rb.targets]) {
    if (r.included && (r.confidence !== 'strong' || r.evidence.occurrences < 2)) fail(`${r.id} included without strong evidence ≥ 2 (§8 inv. 3)`);
    if (r.included && hazard.has(lc(r.subject))) fail(`${r.id} is in a look-alike pair but included`);
    if (hazard.has(lc(r.subject)) && r.confidence !== 'weak') fail(`${r.id} is in a look-alike pair but not weak`);
  }
  for (const p of rb.payees) {
    if (p.evidence.occurrences < 2) fail(`payee ${p.subject} seen fewer than 2 times (§5.3)`);
    if (p.subjectKind === 'contract') fail(`payee ${p.subject} is a contract`);
  }
  for (const t of rb.targets) if (t.selector && FORBIDDEN_SELECTORS[t.selector]) fail(`target ${t.id} uses a forbidden selector (§8 inv. 9)`);
  for (const r of rb.advisory) if (r.included) fail(`advisory rule ${r.id} must never be included in a batch`);
  if (!rb.coverage.complete && rb.blocked.length === 0) fail('incomplete coverage must block batch generation (§9)');
}
