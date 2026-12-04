import type { Rulebook } from '../src/index';

/** The sets a fixture pins: which payees and targets the author proposes by default, and the look-alike pairs. */
export function expectedOf(r: Rulebook) {
  return {
    includedPayees: r.payees.filter((p) => p.included).map((p) => p.subject.toLowerCase()).sort(),
    weakPayees: r.payees.filter((p) => !p.included).map((p) => p.subject.toLowerCase()).sort(),
    includedTargets: r.targets.filter((t) => t.included).map((t) => `${t.subject.toLowerCase()}:${t.selector}`).sort(),
    weakTargets: r.targets.filter((t) => !t.included).map((t) => `${t.subject.toLowerCase()}:${t.selector}`).sort(),
    hazardPairs: r.hazards.map((z) => [z.a.toLowerCase(), z.b.toLowerCase()].sort().join('|')).sort(),
    highHazardPairs: r.hazards.filter((z) => z.severity === 'high').map((z) => [z.a.toLowerCase(), z.b.toLowerCase()].sort().join('|')).sort(),
  };
}
