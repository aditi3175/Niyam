import type { ProofGroup, ProofRow } from '../proof-data';
import { SvgStage } from '../deva-overlay';
import { SafeAnim, type Frame, type Slot } from './safes';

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

type Bucket = { id: string; label: string; tone: 'ok' | 'wait' | 'bad' | 'info'; errors: Set<string>; rows: ProofRow[] };

/** Where a step ended, grouped by what stopped it. Only the error name decides the bucket. */
const BUCKETS: { id: string; label: string; tone: Bucket['tone']; test: (r: ProofRow, o: string) => boolean }[] = [
  { id: 'paid', label: 'Paid out', tone: 'ok', test: (r, o) => r.ok && (o === 'COMPLETED' || o === 'success') },
  { id: 'wait', label: 'Waiting on the one-day lock', tone: 'wait', test: (_, o) => o === 'PENDING' },
  { id: 'cancel', label: 'Cancelled before release', tone: 'wait', test: (_, o) => o === 'CANCELLED' },
  { id: 'role', label: 'Refused: wrong role for this call', tone: 'bad', test: (_, o) => o === 'NoPermission' },
  { id: 'sig', label: 'Refused: signature not the owner’s', tone: 'bad', test: (_, o) => /Signer|Signature/.test(o) },
  { id: 'target', label: 'Refused: target or payload not allowed', tone: 'bad', test: (_, o) => /TargetNotWhitelisted|ResourceNotFound|NotSupported|InvalidPayment/.test(o) },
  { id: 'gov', label: 'Refused: rules change only through governance', tone: 'bad', test: (_, o) => o === 'OnlyCallableByContract' },
  { id: 'note', label: 'Notes', tone: 'info', test: () => true },
];

export function bucketsOf(rows: ProofRow[]): Bucket[] {
  const out = BUCKETS.map((b) => ({ id: b.id, label: b.label, tone: b.tone, errors: new Set<string>(), rows: [] as ProofRow[] }));
  for (const r of rows) {
    const o = outcome(r.actual);
    const i = BUCKETS.findIndex((b) => b.test(r, o));
    out[i]!.rows.push(r);
    if (out[i]!.tone === 'bad') out[i]!.errors.add(o);
  }
  return out.filter((b) => b.rows.length);
}

/* ── ① fortress: every step flies at the account and stops at the gate that decided it ───── */

/** `label` is the list's wording; `ring` the shorter one drawn beside the ring, large enough to read. */
const GATES: { id: string; label: string; ring: string; tone: 'ok' | 'wait' | 'bad' }[] = [
  { id: 'paid', label: 'Listed payee', ring: 'Listed payee', tone: 'ok' },
  { id: 'role', label: 'Wrong role', ring: 'Wrong role', tone: 'bad' },
  { id: 'sig', label: 'Not the owner’s signature', ring: 'Not owner’s signature', tone: 'bad' },
  { id: 'target', label: 'Not on the rulebook', ring: 'Not on the rulebook', tone: 'bad' },
  { id: 'gov', label: 'Rules change only by governance', ring: 'Governance only', tone: 'bad' },
  { id: 'wait', label: 'Held by the one-day lock', ring: 'One-day lock', tone: 'wait' },
];

export function Fortress({ groups }: { groups: ProofGroup[] }) {
  const buckets = bucketsOf(groups.flatMap((g) => g.rows));
  const rowsOf = (id: string) => (id === 'wait' ? [...(buckets.find((b) => b.id === 'wait')?.rows ?? []), ...(buckets.find((b) => b.id === 'cancel')?.rows ?? [])] : buckets.find((b) => b.id === id)?.rows ?? []);
  const errsOf = (id: string) => [...(buckets.find((b) => b.id === id)?.errors ?? [])];
  const notes = buckets.find((b) => b.id === 'note')?.rows.length ?? 0;
  const cx = 500, cy = 330, core = 92, R = 178, rest = 204, from = 470;
  const rad = (d: number) => (d * Math.PI) / 180;
  const pt = (r: number, d: number) => [cx + r * Math.cos(rad(d)), cy + r * Math.sin(rad(d))] as const;
  const arc = (r: number, d0: number, d1: number) => { const [x0, y0] = pt(r, d0); const [x1, y1] = pt(r, d1); return `M${x0} ${y0} A${r} ${r} 0 0 1 ${x1} ${y1}`; };
  let t = 0;
  return (
    <figure className="fort" data-reveal>
      <SvgStage w={1000} h={590} y0={40} className="fort-stage" word={{ x: cx, y: cy - 8, size: 40 }}>
      <svg viewBox="0 40 1000 590" role="img" aria-labelledby="fort-t">
        <title id="fort-t">Every proof step aimed at the account. Payments to listed payees pass into it; every other attempt stops at the check that refused it.</title>
        <circle cx={cx} cy={cy} r={R} className="ring" />
        <circle cx={cx} cy={cy} r={from - 40} className="ring far" />
        <g className="core">
          <circle cx={cx} cy={cy} r={core} />
          <text x={cx} y={cy + 42} className="cap">the account</text>
        </g>
        {GATES.map((g, i) => {
          const c = -90 + i * 60;
          const rows = rowsOf(g.id);
          const step = Math.min(5.2, 44 / Math.max(rows.length, 1));
          const [lx, ly] = pt(R + 62, c);
          const anchor = Math.abs(Math.cos(rad(c))) < 0.3 ? 'middle' : Math.cos(rad(c)) > 0 ? 'start' : 'end';
          return (
            <g key={g.id} className={`gate ${g.tone}`}>
              <path d={arc(R, c - 24, c + 24)} className="gate-arc" />
              <text x={lx} y={ly + 7} textAnchor={anchor} className="gl"><tspan className="gn">{rows.length}</tspan> {g.ring}</text>
              {rows.map((r, j) => {
                const d = c + (j - (rows.length - 1) / 2) * step;
                const end = g.tone === 'ok' ? 34 + j * 18 : rest + (j % 2) * 14;
                const [ex, ey] = g.tone === 'ok' ? [cx - (rows.length - 1) * 9 + j * 18, cy - core + 26] : pt(end, d);
                const [sx, sy] = pt(from, d);
                t += 1;
                return (
                  <a key={r.id} href={`#step-${r.id}`} className="shot" style={{ ['--dx' as string]: `${sx - ex}px`, ['--dy' as string]: `${sy - ey}px`, ['--t' as string]: `${(t * 0.17).toFixed(2)}s` }}>
                    <title>{`${r.id} · ${outcome(r.actual)}`}</title>
                    <g transform={`translate(${ex} ${ey})`}>
                      <circle r="7" className="dot" />
                      {g.tone === 'bad' ? <path d="M-3.5 -3.5 L3.5 3.5 M3.5 -3.5 L-3.5 3.5" className="x" /> : null}
                    </g>
                  </a>
                );
              })}
            </g>
          );
        })}
      </svg>
      </SvgStage>
      {/* the same gates as a list, with the revert errors behind each; on phones it replaces the ring */}
      <ul className="fort-list">
        {GATES.map((g) => {
          const rows = rowsOf(g.id);
          const errs = errsOf(g.id);
          return (
            <li key={g.id} className={`gate ${g.tone}`} title={errs.length ? `Reverted with ${errs.join(', ')}` : undefined}>
              <i aria-hidden />
              <strong>{rows.length}</strong>
              <span>{g.label}</span>
            </li>
          );
        })}
      </ul>
      <figcaption>Each dot is one transaction from the proof run; hover for its id, click to open it.{notes ? ` ${notes} setup notes are not attacks and are not drawn.` : ''}</figcaption>
    </figure>
  );
}

/* ── ② keys: two safes, each opens only when two keys turn together ────────────────────────── */

export type Actor = { name: string; kind: string; role: string | null; vault: boolean; spend: boolean; refused: { id: string; err: string }[]; note?: string };

const SLOTS = [
  { role: 'OWNER', label: 'Owner', cls: 'owner' },
  { role: 'BROADCASTER', label: 'Broadcaster', cls: 'broad' },
  { role: 'RECOVERY', label: 'Guardian', cls: 'rec' },
] as const;

/** A safe's loop, from the roles table: every key holder alone (refused, with its proof steps), then owner + broadcaster. */
function safeOf(k: 'vault' | 'spend', title: string, sub: string, ok: string, actors: Actor[]) {
  const holder = (role: string) => actors.find((a) => a[k] && a.role === role);
  const slots: Slot[] = SLOTS.map((sl) => ({ cls: sl.cls, label: sl.label, held: !!holder(sl.role) }));
  const frames: Frame[] = [
    ...SLOTS.flatMap((sl): Frame[] => {
      const a = holder(sl.role);
      return a?.refused.length ? [{ turned: [sl.cls], open: false, tone: 'bad', caption: `✕ ${a.name} alone · refused (${a.refused.map((r) => r.id).join(' · ')})` }] : [];
    }),
    { turned: ['owner', 'broad'], open: true, tone: 'ok', caption: `✓ Owner + broadcaster · ${ok}` },
    { turned: [], open: false, tone: 'rest', caption: 'Each key alone, then two together.' },
  ];
  const label = `${title}: ${frames.filter((f) => f.tone !== 'rest').map((f) => f.caption.slice(2)).join('; ')}.`;
  return <SafeAnim id={k} title={title} sub={sub} slots={slots} frames={frames} label={label} />;
}

export function KeyMap({ actors }: { actors: Actor[] }) {
  const none = actors.filter((a) => !a.role);
  return (
    <figure className="keys" data-reveal>
      <div className="keys-row">
        {safeOf('vault', 'Vault', 'the big money · opens a day later', 'opens after one day', actors)}
        {safeOf('spend', 'Spend', 'routine payments to listed payees', 'pays a listed payee', actors)}
      </div>
      {none.map((a) => (
        <p key={a.name} className="nokey"><span className="nokey-mark" aria-hidden>⌀</span> <strong>{a.name}</strong>: no key · no role · can’t turn either</p>
      ))}
    </figure>
  );
}
