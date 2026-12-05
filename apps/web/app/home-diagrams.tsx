import Link from 'next/link';
import type { Hazard } from '@niyam/author';
import { PROOF, type ProofRow } from './proof-data';
import { EXAMPLES } from './scan-data';
import { AddrDiff, ShortDiff } from './addr-diff';

/**
 * The home page's pictures. Every address, count and link is read from proof-data.json or examples.json; nothing
 * here is typed in.
 */

const rows = (id: string) => PROOF.groups.find((g) => g.id === id)?.rows ?? [];
const row = (id: string) => PROOF.groups.flatMap((g) => g.rows).find((r) => r.id === id);
const refused = (r: ProofRow) => r.ok && /^reverted/.test(r.actual);

/** The real planted pair from the Poisoning-case example: the payee paid most, and the look-alike planted beside it. */
export function trapPair(): { genuine: string; poison: string; paid: number; poisonPaid: number } | null {
  const rb = EXAMPLES.find((x) => x.id === 'base-real-lookalike')?.rulebook;
  const z: Hazard | undefined = rb?.hazards.find((h) => h.verdict === 'planted' && h.genuine && h.poison);
  if (!z?.genuine || !z.poison) return null;
  return { genuine: z.genuine, poison: z.poison, paid: z.signed[z.genuine]?.payments ?? 0, poisonPaid: z.signed[z.poison]?.payments ?? 0 };
}

/** ② The problem: the real pair, the shared ends highlighted, then what happens if you copy the wrong one. */
export function LookalikeTrap() {
  const t = trapPair();
  if (!t) return null;
  return (
    <figure className="trap" data-diagram="trap">
      <div className="trap-pair">
        <p className="trap-row s-ok"><span className="trap-tag">You paid</span><code><AddrDiff a={t.genuine} other={t.poison} /></code><span className="state">✓ {t.paid} payments</span></p>
        <p className="trap-row s-bad"><span className="trap-tag">Then this appeared</span><code><AddrDiff a={t.poison} other={t.genuine} /></code><span className="state">✕ {t.poisonPaid ? `${t.poisonPaid} payments` : 'never paid'}</span></p>
        <p className="trap-same"><mark className="same">same start</mark> · <mark className="same">same end</mark></p>
      </div>
      <ol className="trap-steps" aria-label="If you copy the wrong one">
        <li>Copy the wrong one</li><li>Sign</li><li className="s-bad">The money is gone</li>
      </ol>
      <figcaption>A real pair, from a real Base wallet&apos;s history.</figcaption>
    </figure>
  );
}

const ICON = {
  read: <svg viewBox="0 0 24 24" aria-hidden><path d="M4 5h16M4 10h16M4 15h10M4 20h7" /></svg>,
  list: <svg viewBox="0 0 24 24" aria-hidden><path d="M4 6l2 2 3-4M4 13l2 2 3-4M12 6h8M12 13h8M12 20h8" /></svg>,
  wall: <svg viewBox="0 0 24 24" aria-hidden><path d="M12 3v18M6 9l12 6M18 9L6 15" /></svg>,
};

/** ③ The fix, in three steps. */
export function HowItWorks() {
  const steps = [
    { icon: ICON.read, t: 'Reads your history', d: 'every payment, every app' },
    { icon: ICON.list, t: 'Lists who you pay', d: 'you review the list' },
    { icon: ICON.wall, t: 'Refuses everything else', d: 'even with your signature', bad: true },
  ];
  return (
    <ol className="how" data-diagram="how">
      {steps.map((s) => <li key={s.t} className={s.bad ? 's-bad' : undefined}>{s.icon}<strong>{s.t}</strong><span>{s.d}</span></li>)}
    </ol>
  );
}

/** Every attempt the account refused, by group, in the order of the proof. */
export function refusedGroups() {
  const LABEL: Record<string, string> = { refused: 'The look-alike', bypass: 'Other routes out', rules: 'One key alone', guardian: 'The guardian' };
  return PROOF.groups.filter((g) => LABEL[g.id]).map((g) => ({ id: g.id, label: LABEL[g.id]!, rows: g.rows.filter(refused) }));
}

/** ④ "24 tried. 24 refused." One square per transaction, each a link to it. */
export function RefusedGrid({ big = false }: { big?: boolean }) {
  const groups = refusedGroups();
  const n = groups.reduce((s, g) => s + g.rows.length, 0);
  return (
    <figure className={`refused${big ? ' big' : ''}`} data-diagram="refused">
      <p className="fig-title"><strong>{n} tried.</strong> <strong className="bad">{n} refused.</strong></p>
      <div className="grid">
        {groups.map((g) => (
          <div key={g.id} className="grp">
            <div className="cells">
              {g.rows.map((r) => (
                <a key={r.id} href={r.link} target="_blank" rel="noreferrer" className="cell" title={`Step ${r.id}: ${r.what}. Refused.`} aria-label={`Step ${r.id}, refused: open on Basescan`}>✕</a>
              ))}
            </div>
            <p className="grp-label">{g.label} <b>{g.rows.length}</b></p>
          </div>
        ))}
      </div>
      <figcaption>Each square is one transaction on Base Sepolia. <Link href="/proof#refused">See every attempt →</Link></figcaption>
    </figure>
  );
}

/** Who tried to change the rules alone (all refused), and the two-key change that went through. */
export function keyAttempts() {
  const r = rows('rules').filter(refused);
  const by = (re: RegExp) => r.filter((x) => re.test(x.id));
  const both = row('2a');
  return {
    alone: [
      { who: 'Owner alone', steps: by(/^3g$/) },
      { who: 'Broadcaster alone', steps: by(/^3h-/) },
      { who: 'Guardian', steps: by(/^3i-/) },
    ],
    both: both && /COMPLETED/.test(both.actual) ? both : null,
  };
}

/** ④ "One key can't change the rules." */
export function KeysDiagram() {
  const k = keyAttempts();
  const key = <svg viewBox="0 0 24 24" aria-hidden className="key"><circle cx="8" cy="12" r="4" /><path d="M12 12h9M18 12v3M21 12v2" /></svg>;
  return (
    <figure className="hkeys" data-diagram="keys">
      <p className="fig-title"><strong>One key can&apos;t change the rules.</strong></p>
      <ul>
        {k.alone.map((a) => (
          <li key={a.who} className="s-bad">
            <span className="hk-who">{key}{a.who}</span>
            <span className="state">✕ refused{a.steps.length > 1 ? ` ×${a.steps.length}` : ''}</span>
            <span className="hk-links">{a.steps.map((s) => <a key={s.id} href={s.link} target="_blank" rel="noreferrer">{s.id} ↗</a>)}</span>
          </li>
        ))}
        {k.both ? (
          <li className="s-ok">
            <span className="hk-who">{key}{key}Owner signs, broadcaster submits</span>
            <span className="state">✓ rules set</span>
            <span className="hk-links"><a href={k.both.link} target="_blank" rel="noreferrer">{k.both.id} ↗</a></span>
          </li>
        ) : null}
      </ul>
    </figure>
  );
}

/** ④ The look-alike payment: the listed payee paid, its one-character look-alike refused, same owner signature. */
export function LookalikePayment() {
  const { payee, lookalike } = PROOF.proofAccount;
  const paid = row('3a'), stop = row('3b');
  if (!paid || !stop) return null;
  return (
    <figure className="hpay" data-diagram="pay">
      <p className="fig-title"><strong>The look-alike payment: refused.</strong></p>
      <ul>
        <li className="s-ok"><ShortDiff a={payee} other={lookalike} /><span className="hp-tag">listed payee</span><span className="state">✓ paid</span><a href={paid.link} target="_blank" rel="noreferrer">tx ↗</a></li>
        <li className="s-bad"><ShortDiff a={lookalike} other={payee} /><span className="hp-tag">look-alike</span><span className="state">✕ refused</span><a href={stop.link} target="_blank" rel="noreferrer">tx ↗</a></li>
      </ul>
      <figcaption>Owner&apos;s valid signature. Money moved: 0.</figcaption>
    </figure>
  );
}
