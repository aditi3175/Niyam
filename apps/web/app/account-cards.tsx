/**
 * Vault vs Spend, benefits and limits, as two cards. One component: /how-it-works#accounts and /provision both render
 * it. Every line is true of the deployed design (README "Who holds what", ARCHITECTURE §2.3).
 */
type Line = [ok: boolean, text: string];

const ACCOUNTS: { k: 'vault' | 'spend'; name: string; use: string; lines: Line[] }[] = [
  {
    k: 'vault', name: 'Vault', use: 'savings',
    lines: [
      [false, 'every payment waits one day'],
      [true, 'listed payees only'],
      [true, 'a waiting payment can be cancelled'],
      [true, 'guardian can recover'],
      [true, 'rule changes need two keys'],
    ],
  },
  {
    k: 'spend', name: 'Spend', use: 'everyday payments',
    lines: [
      [true, 'no wait'],
      [true, 'listed payees only'],
      [true, 'sent by your own relayer key'],
      [false, 'no on-chain spending cap: the balance is the limit'],
    ],
  },
];

export function AccountCards() {
  return (
    <div className="acct-cards" data-account-cards="">
      {ACCOUNTS.map((a) => (
        <article key={a.k} className={`acct-card ${a.k}`} data-account={a.k}>
          <h3>{a.name} <span>{a.use}</span></h3>
          <ul>
            {a.lines.map(([ok, t]) => (
              <li key={t} className={ok ? 'plus' : 'minus'}>
                <i aria-hidden>{ok ? '✓' : '!'}</i><span className="sr-only">{ok ? 'Benefit: ' : 'Limit: '}</span>{t}
              </li>
            ))}
          </ul>
        </article>
      ))}
    </div>
  );
}
