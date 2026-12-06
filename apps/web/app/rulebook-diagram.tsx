import type { Rulebook } from '@niyam/author';
import { short } from './format';
import { SvgStage } from './deva-overlay';

type Kind = 'ok' | 'tick' | 'bad' | 'held';
type Lane = { kind: Kind; label: string; addr: string; title?: string };

/** Never colour alone: each kind has its own mark and line style, and a text label. */
const MARK: Record<Kind, string> = { ok: '✓', tick: '☐', bad: '✕', held: '–' };

/** What this rulebook lets out of the account and what it stops, lane by lane, from the scan itself. */
export function lanesOf(rb: Rulebook): Lane[] {
  const payees = rb.payees.filter((p) => p.included).sort((a, b) => b.evidence.occurrences - a.evidence.occurrences);
  const targets = rb.targets.filter((t) => t.included).sort((a, b) => b.evidence.occurrences - a.evidence.occurrences);
  const held = rb.payees.filter((p) => !p.included).length + rb.targets.filter((t) => !t.included).length;
  const planted = rb.hazards.filter((z) => z.verdict === 'planted' && z.poison).map((z) => z.poison!);
  const lanes: Lane[] = payees.slice(0, 3).map((p) => ({ kind: 'ok', label: `payee · paid ${p.evidence.occurrences}×`, addr: short(p.subject), title: p.subject }));
  if (payees.length > 3) lanes.push({ kind: 'ok', label: 'more payees', addr: `+${payees.length - 3} allowed` });
  lanes.push(...targets.slice(0, 2).map((t): Lane => ({ kind: 'tick', label: 'app · needs your tick', addr: short(t.subject), title: t.subject })));
  if (targets.length > 2) lanes.push({ kind: 'tick', label: 'more apps', addr: `+${targets.length - 2} need your tick` });
  lanes.push(...planted.map((a): Lane => ({ kind: 'bad', label: 'planted look-alike', addr: short(a), title: a })));
  if (held) lanes.push({ kind: 'held', label: 'held back', addr: `${held} left out` });
  lanes.push({ kind: 'bad', label: 'every other address', addr: 'refused on-chain' });
  return lanes;
}

/**
 * The landing page's picture, drawn from this scan: the account, the नियम guard, and one lane per kind of
 * destination. Phones get the same lanes as a list.
 */
export function RulebookDiagram({ rb }: { rb: Rulebook }) {
  const lanes = lanesOf(rb);
  const row = 56, top = 34, H = top * 2 + (lanes.length - 1) * row, cy = H / 2;
  const you = 56, shield = 236, dest = 452, destW = 248;
  const y = (i: number) => top + i * row;
  const path = (ly: number) => `M${you + 34} ${cy} L${shield - 32} ${cy} C ${shield + 40} ${cy}, ${shield + 50} ${ly}, ${dest - 86} ${ly} L ${dest - 6} ${ly}`;
  return (
    <figure className="rbd" aria-label="What this rulebook allows and refuses">
      <SvgStage w={720} h={H} className="rbd-stage" word={{ x: shield, y: cy + 2, size: 22 }}>
      <svg viewBox={`0 0 720 ${H}`} role="img" aria-labelledby="rbd-t">
        <title id="rbd-t">{lanes.map((l) => `${l.label}: ${l.addr} (${l.kind === 'ok' ? 'allowed' : l.kind === 'tick' ? 'only if ticked' : l.kind === 'bad' ? 'refused' : 'left out'})`).join('; ')}</title>
        {lanes.map((l, i) => <path key={i} d={path(y(i))} className={`lane ${l.kind}`} />)}
        {lanes.map((l, i) => l.kind === 'bad' ? (
          <g key={`w${i}`} className="wall">
            <line x1={dest - 50} y1={y(i) - 14} x2={dest - 50} y2={y(i) + 14} />
          </g>
        ) : null)}
        <g className="node you">
          <circle cx={you} cy={cy} r="34" />
          <rect x={you - 16} y={cy - 12} width="32" height="24" rx="5" />
          <circle cx={you + 8} cy={cy} r="3" />
          <text x={you} y={cy + 56}>{short(rb.subject)}</text>
        </g>
        <g className="node shield" transform={`translate(${shield - 250} ${cy - 160})`}>
          <path d="M250 112 L290 126 V160 C290 188 272 204 250 212 C228 204 210 188 210 160 V126 Z" />
        </g>
        {lanes.map((l, i) => (
          <g key={`d${i}`} className={`dest ${l.kind}`}>
            {l.title ? <title>{l.title}</title> : null}
            <rect x={dest} y={y(i) - 21} width={destW} height="42" rx="21" />
            <text x={dest + 20} y={y(i) - 3} className="lbl">{l.label}</text>
            <text x={dest + 20} y={y(i) + 13} className={l.title ? 'addr' : 'addr prose'}>{l.addr}</text>
            <text x={dest + destW - 24} y={y(i) + 6} className="mark">{MARK[l.kind]}</text>
          </g>
        ))}
      </svg>
      </SvgStage>
      <ul className="rbd-list">
        {lanes.map((l, i) => (
          <li key={i} className={`s-${l.kind}`} title={l.title}>
            <i aria-hidden>{MARK[l.kind]}</i>
            <span><b>{l.label}</b>{l.title ? <code>{l.addr}</code> : <em>{l.addr}</em>}</span>
          </li>
        ))}
      </ul>
      <figcaption>
        <span className="k"><i className="s-ok">✓</i> allowed</span><span className="k"><i className="s-tick">☐</i> only if you tick it</span><span className="k"><i className="s-bad">✕</i> refused on-chain</span>{lanes.some((l) => l.kind === 'held') ? <span className="k"><i className="s-held">–</i> left out</span> : null}
      </figcaption>
    </figure>
  );
}

/** Payments per address: one bar each, the planted look-alikes at zero. A single series: the title names it. */
export function PayeeChart({ rb }: { rb: Rulebook }) {
  const rows = [
    ...rb.payees.map((p) => ({ addr: p.subject, n: p.evidence.occurrences, state: p.included ? 'allowed' : 'held back' })),
    ...rb.hazards.filter((z) => z.verdict === 'planted' && z.poison).map((z) => ({ addr: z.poison!, n: z.signed[z.poison!]?.payments ?? 0, state: 'planted look-alike' })),
  ].sort((a, b) => b.n - a.n).slice(0, 8);
  if (rows.length < 2) return null;
  const max = Math.max(...rows.map((r) => r.n), 1);
  return (
    <figure className="pchart">
      <figcaption>Payments sent, per address</figcaption>
      <ul>
        {rows.map((r) => (
          <li key={r.addr} className={r.state === 'allowed' ? 's-ok' : r.state === 'held back' ? 's-held' : 's-bad'} title={`${r.addr}: ${r.n} payment${r.n === 1 ? '' : 's'}, ${r.state}`}>
            <code>{short(r.addr)}</code>
            <span className="track"><span className="bar" style={{ width: `${(r.n / max) * 100}%` }} /></span>
            <span className="val">{r.n}×</span>
            <span className="st">{r.state === 'allowed' ? '✓ allowed' : r.state === 'held back' ? '– held back' : '✕ never paid, refused'}</span>
          </li>
        ))}
      </ul>
    </figure>
  );
}
