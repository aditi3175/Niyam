import type { ReactNode } from 'react';

export type StepState = 'done' | 'current' | 'later';
const STATUS: Record<StepState, string> = { done: 'done', current: 'now', later: 'later' };

/** The three /provision steps, in order. `sub` is the flowchart's subtitle. */
export const PROV_STEPS = [
  { n: 1, title: 'Review', sub: 'check what you sign', icon: 'review' },
  { n: 2, title: 'Mint', sub: 'two accounts, your wallet', icon: 'mint' },
  { n: 3, title: 'Approve & read back', sub: 'sign, then check on-chain', icon: 'approve' },
] as const;

/** Which step is current: the first not done. Status is only what has happened, never assumed. */
export const statesOf = (done: [boolean, boolean, boolean]): StepState[] => {
  const cur = done.findIndex((d) => !d);
  return done.map((d, i) => (d ? 'done' : i === cur ? 'current' : 'later'));
};

const ICON: Record<(typeof PROV_STEPS)[number]['icon'], ReactNode> = {
  review: <><circle cx="11" cy="11" r="6.5" /><path d="M16 16l5 5" /></>,
  mint: <><rect x="4" y="7" width="16" height="13" rx="2.5" /><path d="M12 10.5v6M9 13.5h6M8 7V5.5a4 4 0 0 1 8 0V7" /></>,
  approve: <><path d="M5 12.5l4.5 4.5L19 7.5" /></>,
};

/** Review → Mint → Approve & read back: current step highlighted, finished steps ticked. Stacks on phones. */
export function ProvChart({ states }: { states: StepState[] }) {
  return (
    <ol className="pflow" aria-label="Provisioning steps">
      {PROV_STEPS.map((s, i) => (
        <li key={s.n} className={`pc is-${states[i]}`} data-pflow={s.n} aria-current={states[i] === 'current' ? 'step' : undefined}>
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">{states[i] === 'done' ? ICON.approve : ICON[s.icon]}</svg>
          <span className="pc-t">{s.title}</span>
          <span className="pc-s">{s.sub}</span>
          <span className="sr-only">: {STATUS[states[i]!]}</span>
        </li>
      ))}
    </ol>
  );
}

/** One step's panel: a single line when closed. Only the current step opens by itself. */
export function ProvStep({ n, title, state, line, children }: { n: number; title: string; state: StepState; line?: ReactNode; children: ReactNode }) {
  return (
    <li className={`pstep is-${state}`} data-pstep={n}>
      <details open={state === 'current'}>
        <summary className="pstep-head">
          <span className="pstep-n" aria-hidden>{state === 'done' ? '✓' : n}</span>
          <h2 id={`pstep-${n}`}>{title}</h2>
          <span className="pstep-status">{STATUS[state]}</span>
          {line ? <span className="pstep-line">{line}</span> : null}
        </summary>
        <div className="pstep-body">{children}</div>
      </details>
    </li>
  );
}
