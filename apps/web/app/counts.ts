import type { Rulebook } from '@niyam/author';

/**
 * One count of the apps (contract targets) a scan found, worded the same on every page: "2 apps · 2 called once".
 * The first number is the apps proposed (used more than once); the second, apps called only once, never proposed.
 * No app is in any batch unless the owner ticks it.
 */
export function appsLine(rb: Pick<Rulebook, 'targets'>): string {
  const n = rb.targets.filter((t) => t.included).length;
  const once = rb.targets.filter((t) => t.evidence.occurrences === 1).length;
  return `${n} ${n === 1 ? 'app' : 'apps'}${once ? ` · ${once} called once` : ''}`;
}
