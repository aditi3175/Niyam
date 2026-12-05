import type { ReactNode } from 'react';

/** One step of the /provision stepper: number, title, status (to do / done), then its body. */
export function ProvStep({ n, title, done, children }: { n: number; title: string; done: boolean; children: ReactNode }) {
  return (
    <li className={`pstep ${done ? 'is-done' : 'is-todo'}`} data-pstep={n} aria-labelledby={`pstep-${n}`}>
      <div className="pstep-head">
        <span className="pstep-n" aria-hidden>{done ? '✓' : n}</span>
        <h2 id={`pstep-${n}`}>{title}</h2>
        <span className="pstep-status">{done ? 'done' : 'to do'}</span>
      </div>
      <div className="pstep-body">{children}</div>
    </li>
  );
}
