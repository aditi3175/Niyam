import type { ReactNode } from 'react';
import { PROOF } from './proof-data';
import { short } from './format';
import { SvgStage } from './deva-overlay';

/** Where things sit. `wide` is the desktop drawing; `narrow` is redrawn for phones so its labels stay ≥ 11px. */
type Geo = { w: number; you: number; shield: number; dest: number; destW: number; stop: number; youLabel: [number, number, 'middle' | 'start'] };
const WIDE: Geo = { w: 640, you: 58, shield: 250, dest: 452, destW: 186, stop: 0.86, youLabel: [58, 218, 'middle'] };
const NARROW: Geo = { w: 360, you: 34, shield: 112, dest: 192, destW: 166, stop: 0.9, youLabel: [50, 238, 'middle'] };

/**
 * The idea in one picture: payments leave your account through the नियम guard. Two lanes pass; the one-character
 * look-alike (the real pair from the on-chain proof) hits the wall. Animated with SMIL; static without it.
 */
export function GuardDiagram({ caption }: { caption?: ReactNode } = {}) {
  return (
    <figure className="guard" data-reveal style={{ ['--d' as string]: 3 }}>
      <Drawing g={WIDE} id="wide" />
      <Drawing g={NARROW} id="narrow" />
      <figcaption>
        {caption ?? <><strong>Same start, same end, one character apart.</strong> Listed payees pass; the look-alike is refused on-chain. Both addresses are the proof account&apos;s; the app lane is an example.</>}
      </figcaption>
    </figure>
  );
}

function Drawing({ g, id }: { g: Geo; id: string }) {
  const payee = short(PROOF.proofAccount.payee);
  const fake = short(PROOF.proofAccount.lookalike);
  const lanes = [
    { y: 70, kind: 'ok', label: 'your payee', addr: payee, begin: '0s' },
    { y: 160, kind: 'ok', label: 'an app (example)', addr: 'swap() only', begin: '1.1s' },
    { y: 250, kind: 'bad', label: 'look-alike', addr: fake, begin: '2.2s' },
  ] as const;
  const wide = g.w === 640;
  // wide: exactly the original curve (M92 160 L218 160 C 290 160, 300 y, 372 y L 452 y); narrow: the same shape, tighter
  const path = (y: number) => wide
    ? `M${g.you + 34} 160 L${g.shield - 32} 160 C ${g.shield + 40} 160, ${g.shield + 50} ${y}, ${g.dest - 86} ${y} L ${g.dest - 6} ${y}`
    : `M${g.you + 34} 160 L${g.shield - 32} 160 C ${g.shield} 160, ${g.shield + 10} ${y}, ${g.dest - 12} ${y} L ${g.dest - 6} ${y}`;
  const wallX = g.dest - (wide ? 50 : 18);
  const tx = g.dest + (wide ? 20 : 16);
  return (
    <SvgStage w={g.w} h={320} className={`guard-stage guard-${id}`} word={{ x: g.shield, y: 160, size: 22 }}>
    <svg viewBox={`0 0 ${g.w} 320`} role="img" aria-labelledby={`guard-t-${id}`}>
      <title id={`guard-t-${id}`}>Payments leave your account through the Niyam guard. Listed payees pass; a look-alike address is refused on-chain.</title>

      {lanes.map((l) => <path key={l.y} d={path(l.y)} className={`lane ${l.kind}`} />)}

      {/* the wall on the look-alike lane */}
      <g className="wall">
        <line x1={wallX} y1="232" x2={wallX} y2="268" />
        <path d={`M${wallX - 10} 242 l20 16 M${wallX + 10} 242 l-20 16`} />
      </g>

      {/* your account */}
      <g className="node you">
        <circle cx={g.you} cy="160" r="34" />
        <rect x={g.you - 16} y="148" width="32" height="24" rx="5" />
        <circle cx={g.you + 8} cy="160" r="3" />
        <text x={g.youLabel[0]} y={g.youLabel[1]} textAnchor={g.youLabel[2]}>your account</text>
      </g>

      {/* the guard */}
      <g className="node shield" transform={`translate(${g.shield - 250} 0)`}>
        <path d="M250 112 L290 126 V160 C290 188 272 204 250 212 C228 204 210 188 210 160 V126 Z" />
      </g>

      {lanes.map((l) => (
        <g key={l.y} className={`dest ${l.kind}`}>
          <rect x={g.dest} y={l.y - 22} width={g.destW} height="44" rx="22" />
          <text x={tx} y={l.y - 4} className="lbl">{l.label}</text>
          <text x={tx} y={l.y + 15} className="addr">{l.addr}</text>
          <text x={g.dest + g.destW - (wide ? 24 : 18)} y={l.y + 6} className="mark">{l.kind === 'ok' ? '✓' : '✕'}</text>
        </g>
      ))}

      {/* packets */}
      {lanes.map((l) => l.kind === 'ok' ? (
        <circle key={`p${l.y}`} r="6" className="packet ok">
          <animateMotion dur="3.3s" begin={l.begin} repeatCount="indefinite" path={path(l.y)} keyPoints="0;1;1" keyTimes="0;0.8;1" calcMode="linear" />
          <animate attributeName="opacity" dur="3.3s" begin={l.begin} repeatCount="indefinite" values="0;1;1;0;0" keyTimes="0;0.06;0.74;0.8;1" />
        </circle>
      ) : (
        <g key={`p${l.y}`}>
          <circle r="6" className="packet bad">
            <animateMotion dur="3.3s" begin={l.begin} repeatCount="indefinite" path={path(l.y)} keyPoints={`0;${g.stop};${g.stop}`} keyTimes="0;0.62;1" calcMode="linear" />
            <animate attributeName="fill" dur="3.3s" begin={l.begin} repeatCount="indefinite" values="#7A2E1C;#7A2E1C;#B3261E;#B3261E" keyTimes="0;0.6;0.64;1" />
            <animate attributeName="opacity" dur="3.3s" begin={l.begin} repeatCount="indefinite" values="0;1;1;0;0" keyTimes="0;0.06;0.7;0.86;1" />
          </circle>
          <circle cx={wallX - 8} cy="250" r="8" className="burst">
            <animate attributeName="r" dur="3.3s" begin={l.begin} repeatCount="indefinite" values="0;0;8;30;30" keyTimes="0;0.6;0.62;0.86;1" />
            <animate attributeName="opacity" dur="3.3s" begin={l.begin} repeatCount="indefinite" values="0;0;0.9;0;0" keyTimes="0;0.6;0.62;0.86;1" />
          </circle>
        </g>
      ))}
    </svg>
    </SvgStage>
  );
}
