'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

export const GITHUB_URL = 'https://github.com/aditi3175/Niyam';
/** [href, label, short label for the narrowest phones (the nav never wraps)] */
const LINKS = [['/', 'Scan', ''], ['/how-it-works', 'How it works', 'How'], ['/proof', 'Proof', ''], ['/provision', 'Provision', '']] as const;

/** The header keeps the plain name; the नियम wordmark lives once, in the home hero. */
export function Nav() {
  const path = usePathname();
  return (
    <header className="site-head">
      <nav aria-label="Main">
        <Link href="/" className="brand">Niyam</Link>
        {LINKS.map(([href, label, shortLabel]) => (
          <Link key={href} href={href} className="nav" aria-current={path === href ? 'page' : undefined} aria-label={shortLabel ? label : undefined}>
            {shortLabel ? <><span className="lbl-full">{label}</span><span className="lbl-short" aria-hidden>{shortLabel}</span></> : label}
          </Link>
        ))}
        <a href={GITHUB_URL} className="nav" target="_blank" rel="noreferrer">GitHub</a>
      </nav>
    </header>
  );
}
