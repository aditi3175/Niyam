'use client';

import { useEffect, useRef, useState } from 'react';

export type SlotCls = 'owner' | 'broad' | 'rec';
export type Slot = { cls: SlotCls; label: string; held: boolean };
/** One beat of the loop: which keys turn, and the caption above the safe. */
export type Frame = { turned: SlotCls[]; open: boolean; tone: 'bad' | 'ok' | 'rest'; caption: string };

const DX: Record<SlotCls, number> = { owner: -104, broad: 0, rec: 104 };
const X = 170, Y = 170;
const MS = { bad: 2800, ok: 4200, rest: 1600 } as const;

/** The safe, flat and front-on. No text inside: labels and captions are HTML, so they stay readable at any width. */
function Drawing({ id, slots, f }: { id: string; slots: Slot[]; f: Frame }) {
  return (
    <svg viewBox="0 62 340 236" aria-hidden="true" focusable="false" className={`safe-svg${f.open ? ' open' : ''}${f.tone === 'bad' ? ' refused' : ''}`}>
      <defs><clipPath id={`clip-${id}`}><rect x={X - 132} y={Y - 84} width="264" height="182" rx="12" /></clipPath></defs>
      <rect x={X - 150} y={Y - 100} width="300" height="214" rx="18" className="safe-shell" />
      <rect x={X - 128} y={Y + 114} width="34" height="10" rx="3" className="foot" />
      <rect x={X + 94} y={Y + 114} width="34" height="10" rx="3" className="foot" />
      <g className="inside">{[0, 1, 2].map((i) => <rect key={i} x={X - 60} y={Y + 30 - i * 26} width="120" height="20" rx="4" />)}</g>
      <g clipPath={`url(#clip-${id})`}>
        <g className="door">
          <rect x={X - 132} y={Y - 84} width="264" height="182" rx="12" className="plate" />
          <g className="dial" style={{ transformOrigin: `${X}px ${Y - 38}px` }}>
            <circle cx={X} cy={Y - 38} r="28" />
            <line x1={X} y1={Y - 38} x2={X} y2={Y - 58} className="needle" />
          </g>
          {slots.map((s) => {
            const hx = X + DX[s.cls], hy = Y + 26;
            const on = f.turned.includes(s.cls);
            return (
              <g key={s.cls} className={`slot ${s.cls}${s.held ? '' : ' empty'}${on ? ' on' : ''}`}>
                <circle cx={hx} cy={hy} r="17" className="ring" />
                {s.held ? <g className="key" style={{ transformOrigin: `${hx}px ${hy}px` }}>
                  <rect x={hx - 5} y={hy - 15} width="10" height="30" rx="5" />
                  <circle cx={hx} cy={hy - 7} r="2" className="eye" />
                </g> : null}
                {on && f.tone === 'bad' ? <path d={`M${hx + 14} ${hy - 30} l10 10 m0 -10 l-10 10`} className="x" /> : null}
              </g>
            );
          })}
        </g>
      </g>
    </svg>
  );
}

/** A caption with its step ids kept whole (never broken at their hyphen). */
const Cap = ({ text }: { text: string }) => <span>{text.split(/(\d[a-z]?(?:-[a-z0-9]+)*)/).map((p, i) => (i % 2 ? <span key={i} className="nobr">{p}</span> : p))}</span>;

const Labels = ({ slots }: { slots: Slot[] }) => (
  <div className="safe-labels" aria-hidden="true">
    {slots.map((s) => <span key={s.cls} style={{ left: `${((X + DX[s.cls]) / 340) * 100}%` }} className={s.held ? undefined : 'empty'}>{s.label}</span>)}
  </div>
);

/**
 * One safe and its loop: each key alone turns and is refused, then two keys turn and the door slides open.
 * The caption sits in a fixed-height area above the safe and only its text changes. Hover or focus pauses;
 * with reduced motion, the refused and opened states are shown side by side, still.
 */
export function SafeAnim({ id, title, sub, slots, frames, label }: { id: string; title: string; sub: string; slots: Slot[]; frames: Frame[]; label: string }) {
  const [i, setI] = useState(frames.length - 2); // the opened state until the loop starts (and without JS)
  const paused = useRef(false);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let n = frames.length - 1; // start from rest
    setI(n);
    let t: ReturnType<typeof setTimeout>;
    const tick = () => {
      if (!paused.current) { n = (n + 1) % frames.length; setI(n); }
      t = setTimeout(tick, paused.current ? 400 : MS[frames[n]!.tone]);
    };
    t = setTimeout(tick, MS.rest);
    return () => clearTimeout(t);
  }, [frames]);
  const f = frames[i]!;
  const refused = frames.filter((x) => x.tone === 'bad');
  const opened = frames.find((x) => x.tone === 'ok')!;
  return (
    <div className={`safe-col ${id}`} role="img" aria-label={label}
      onMouseEnter={() => (paused.current = true)} onMouseLeave={() => (paused.current = false)}
      onFocus={() => (paused.current = true)} onBlur={() => (paused.current = false)}>
      <p className="s-title">{title}</p>
      <p className="s-sub">{sub}</p>
      <div className="safe-live">
        <p className={`safe-cap ${f.tone}`} data-safe-caption=""><Cap text={f.caption} /></p>
        <div className="safe-fig"><Drawing id={`${id}-live`} slots={slots} f={f} /><Labels slots={slots} /></div>
      </div>
      <div className="safe-still">
        <div>
          <ul className="safe-cap bad">{refused.map((x) => <li key={x.caption}><Cap text={x.caption} /></li>)}</ul>
          <div className="safe-fig"><Drawing id={`${id}-no`} slots={slots} f={{ ...refused[0]!, turned: refused.flatMap((x) => x.turned) }} /><Labels slots={slots} /></div>
        </div>
        <div>
          <p className="safe-cap ok"><Cap text={opened.caption} /></p>
          <div className="safe-fig"><Drawing id={`${id}-ok`} slots={slots} f={opened} /><Labels slots={slots} /></div>
        </div>
      </div>
    </div>
  );
}
