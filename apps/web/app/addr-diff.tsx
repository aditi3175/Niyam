/**
 * One highlighting rule for every look-alike pair on the site: the leading and trailing characters an address shares
 * with its look-alike are highlighted (that is all most people check), and the middle, where they differ, is dimmed.
 */

/** Shared leading and trailing hex characters of two addresses (after 0x). */
export function sharedEnds(a: string, other: string): { p: number; q: number } {
  const x = a.slice(2).toLowerCase(), y = other.slice(2).toLowerCase();
  let p = 0; while (p < 40 && x[p] === y[p]) p++;
  let q = 0; while (q < 40 - p && x[39 - q] === y[39 - q]) q++;
  return { p, q };
}

/** The look-alike of `a` that shares the most characters with it: the one a glance would confuse it with. */
export function closest(a: string, others: string[]): string | undefined {
  let best: string | undefined, score = -1;
  for (const o of others) { const { p, q } = sharedEnds(a, o); if (p + q > score) { score = p + q; best = o; } }
  return best;
}

/** The full address: matching start and end highlighted, the differing middle dimmed. Without `other`, plain. */
export function AddrDiff({ a, other }: { a: string; other?: string }) {
  if (!other) return <>{a}</>;
  const { p, q } = sharedEnds(a, other);
  return <><mark className="same">{a.slice(0, 2 + p)}</mark><span className="differ">{a.slice(2 + p, 42 - q)}</span>{q ? <mark className="same">{a.slice(42 - q)}</mark> : null}</>;
}
