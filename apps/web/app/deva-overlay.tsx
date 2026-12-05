import type { ReactNode } from 'react';

/**
 * नियम over an SVG drawing, as HTML text (the sidebar's font stack), never as SVG <text>: Chrome can mis-shape
 * Devanagari in SVG. `x`, `y` (the glyphs' visual centre) and `size` are in the drawing's viewBox units; the stage
 * is a size container, so the word scales with the drawing.
 */
export function SvgStage({ w, h, y0 = 0, className, word, children }: {
  w: number; h: number; y0?: number; className?: string; children: ReactNode;
  word: { x: number; y: number; size: number };
}) {
  return (
    <div className={`svg-stage${className ? ` ${className}` : ''}`}>
      {children}
      <span className="deva-over" lang="sa" aria-hidden="true"
        style={{ left: `${(word.x / w) * 100}%`, top: `${((word.y - y0) / h) * 100}%`, fontSize: `${(word.size / w) * 100}cqi` }}>नियम</span>
    </div>
  );
}
