/* ── shared: what a step's result means ─────────────────────────────────────────────────────── */

/** The one word that matters in a result: the revert error, or the record's final status. */
export function outcome(actual: string): string {
  const rev = actual.match(/^reverted:\s*([A-Za-z]+)/);
  if (rev) return rev[1]!;
  const st = actual.match(/\b(COMPLETED|CANCELLED|PENDING|FAILED)\b/);
  if (st) return st[1]!;
  if (actual.startsWith('not run')) return 'documented, not executed';
  if (/^success/.test(actual)) return 'success';
  return 'recorded';
}
