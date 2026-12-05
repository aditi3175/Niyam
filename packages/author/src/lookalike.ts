import type { Address } from '@niyam/config';

/** Minimum shared leading or trailing hex characters for two addresses to count as a look-alike pair (§5.2). */
export const LOOKALIKE_MIN = 4;

/** A pair is `high` severity when the shared leading + trailing characters reach this: chance does not produce it. */
export const HIGH_SEVERITY_CHARS = 7;

/** A pair's severity from its shared leading and trailing characters: `high` from HIGH_SEVERITY_CHARS (7) up. */
export const severityOf = (prefix: number, suffix: number): 'high' | 'low' => (prefix + suffix >= HIGH_SEVERITY_CHARS ? 'high' : 'low');

/** Mint/burn sinks: not counterparties anyone pays, and similar to each other by construction. */
export const NOT_COUNTERPARTIES = new Set(['0x0000000000000000000000000000000000000000', '0x000000000000000000000000000000000000dead']);

const body = (a: string) => a.toLowerCase().replace(/^0x/, '');

export function sharedPrefix(a: string, b: string): number {
  const x = body(a), y = body(b);
  let i = 0;
  while (i < 40 && x[i] === y[i]) i++;
  return i;
}

export function sharedSuffix(a: string, b: string): number {
  const x = body(a), y = body(b);
  let i = 0;
  while (i < 40 && x[39 - i] === y[39 - i]) i++;
  return i;
}

/**
 * All distinct pairs sharing ≥ LOOKALIKE_MIN leading OR trailing hex characters. Bucketed by the first and
 * last four characters, so cost is linear in the address count plus the number of pairs.
 */
export function findLookalikePairs(addresses: Iterable<Address>): { a: Address; b: Address; prefix: number; suffix: number }[] {
  const uniq = new Map<string, Address>();
  for (const a of addresses) if (!NOT_COUNTERPARTIES.has(a.toLowerCase())) uniq.set(a.toLowerCase(), a);
  const byPre = new Map<string, Address[]>();
  const bySuf = new Map<string, Address[]>();
  for (const a of uniq.values()) {
    const b = body(a);
    const p = b.slice(0, LOOKALIKE_MIN), s = b.slice(-LOOKALIKE_MIN);
    (byPre.get(p) ?? byPre.set(p, []).get(p)!).push(a);
    (bySuf.get(s) ?? bySuf.set(s, []).get(s)!).push(a);
  }
  const seen = new Set<string>();
  const out: { a: Address; b: Address; prefix: number; suffix: number }[] = [];
  for (const bucket of [...byPre.values(), ...bySuf.values()]) {
    for (let i = 0; i < bucket.length; i++) {
      for (let j = i + 1; j < bucket.length; j++) {
        const [a, b] = [bucket[i]!, bucket[j]!].sort((x, y) => x.toLowerCase().localeCompare(y.toLowerCase())) as [Address, Address];
        const key = `${a.toLowerCase()}|${b.toLowerCase()}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ a, b, prefix: sharedPrefix(a, b), suffix: sharedSuffix(a, b) });
      }
    }
  }
  return out;
}
