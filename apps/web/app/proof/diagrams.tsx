import type { ProofGroup, ProofRow } from '../proof-data';
import { SvgStage } from '../deva-overlay';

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
            <li key={g.id} className={`gate ${g.tone}`}>
              <i aria-hidden />
              <strong>{rows.length}</strong>
              <span>{g.label}{errs.length ? <code>{errs.join(' · ')}</code> : null}</span>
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
  { role: 'OWNER', label: 'Owner', cls: 'owner', dx: -104 },
  { role: 'BROADCASTER', label: 'Broadcaster', cls: 'broad', dx: 0 },
  { role: 'RECOVERY', label: 'Guardian', cls: 'rec', dx: 104 },
] as const;

/** A safe seen from the front: three keyholes, one per role. The loop turns each key alone (refused), then two together (opens). */
function Safe({ k, title, sub, ok, actors }: { k: 'vault' | 'spend'; title: string; sub: string; ok: [string, string]; actors: Actor[] }) {
  const x = 170, y = 170;
  const holder = (role: string) => actors.find((a) => a[k] && a.role === role);
  return (
    <div className={`safe-col ${k}`}>
      <p className="s-title">{title}</p>
      <p className="s-sub">{sub}</p>
      <svg viewBox="0 6 340 300" role="img" aria-label={`${title}: any key turned alone is refused; ${ok[0].toLowerCase()} ${ok[1]}.`}>
    <g className={`safe ${k}`}>
      {SLOTS.map((sl) => {
        const a = holder(sl.role);
        if (!a?.refused.length) return null;
        return (
          <g key={sl.role} className={`flash ${sl.cls}`}>
            <text x={x} y={y - 140}><tspan className="fx">✕ </tspan>{a.name} alone</text>
            <text x={x} y={y - 116}>{a.refused.map((r) => r.id).join(' · ')}</text>
          </g>
        );
      })}
      <g className="flash okmsg">
        <text x={x} y={y - 140}>✓ {ok[0]}</text>
        <text x={x} y={y - 116}>{ok[1]}</text>
      </g>
      <g className="body">
        <rect x={x - 150} y={y - 100} width="300" height="214" rx="18" className="safe-shell" />
        <rect x={x - 128} y={y + 114} width="34" height="10" rx="3" className="foot" />
        <rect x={x + 94} y={y + 114} width="34" height="10" rx="3" className="foot" />
        <g className="inside">
          {[0, 1, 2].map((i) => <rect key={i} x={x - 60} y={y + 30 - i * 26} width="120" height="20" rx="4" />)}
        </g>
        <g className="door" style={{ transformOrigin: `${x - 132}px ${y}px` }}>
          <rect x={x - 132} y={y - 84} width="264" height="182" rx="12" className="plate" />
          <rect x={x - 140} y={y - 50} width="10" height="26" rx="3" className="hinge" />
          <rect x={x - 140} y={y + 46} width="10" height="26" rx="3" className="hinge" />
          <g className="dial" style={{ transformOrigin: `${x}px ${y - 38}px` }}>
            <circle cx={x} cy={y - 38} r="28" />
            {Array.from({ length: 12 }, (_, i) => {
              const t = (i * Math.PI) / 6;
              return <line key={i} x1={x + 20 * Math.cos(t)} y1={y - 38 + 20 * Math.sin(t)} x2={x + 25 * Math.cos(t)} y2={y - 38 + 25 * Math.sin(t)} />;
            })}
            <line x1={x} y1={y - 38} x2={x} y2={y - 56} className="needle" />
          </g>
          {SLOTS.map((sl) => {
            const a = holder(sl.role);
            const hx = x + sl.dx, hy = y + 26;
            return (
              <g key={sl.role} className={`slot ${sl.cls}${a ? '' : ' empty'}`}>
                <circle cx={hx} cy={hy} r="17" className="ring" />
                <g className="key2" style={{ transformOrigin: `${hx}px ${hy}px` }}>
                  <g className="key" style={{ transformOrigin: `${hx}px ${hy}px` }}>
                    <rect x={hx - 5} y={hy - 15} width="10" height="30" rx="5" />
                    <circle cx={hx} cy={hy - 7} r="2" className="eye" />
                  </g>
                </g>
                <text x={hx} y={hy + 44} className="s-who">{sl.label}</text>
              </g>
            );
          })}
        </g>
      </g>
    </g>
      </svg>
    </div>
  );
}

export function KeyMap({ actors }: { actors: Actor[] }) {
  const none = actors.filter((a) => !a.role);
  return (
    <figure className="keys" data-reveal>
      <div className="keys-row">
        <Safe k="vault" title="Vault" sub="the big money · opens a day later" ok={['Owner + broadcaster:', 'opens after one day']} actors={actors} />
        <Safe k="spend" title="Spend" sub="routine payments to listed payees" ok={['Owner + broadcaster:', 'pays a listed payee']} actors={actors} />
      </div>
      {none.map((a) => (
        <p key={a.name} className="nokey"><span className="nokey-mark" aria-hidden>⌀</span> <strong>{a.name}</strong>: no key · no role · can’t turn either</p>
      ))}
    </figure>
  );
}
