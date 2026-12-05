'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';

export const GITHUB_URL = 'https://github.com/aditi3175/Niyam';
const LINKS = [['/', 'Scan'], ['/how-it-works', 'How it works'], ['/proof', 'Proof'], ['/provision', 'Provision']] as const;

/**
 * The maroon sidebar (≥1024px): wordmark, the large नियम, the nav and one scope line. Below 1024px it is a top bar
 * with a small नियम and a menu button.
 */
export function Sidebar() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  return (
    <header className="shell-side">
      <div className="shell-side-top">
        <Link href="/" className="shell-side-wordmark">niyam</Link>
        <p className="shell-side-deva" lang="sa" aria-hidden="true">नियम</p>
        <button type="button" className="shell-side-menu" aria-expanded={open} aria-controls="side-nav" onClick={() => setOpen((o) => !o)}>
          {open ? 'Close' : 'Menu'}
        </button>
      </div>
      <div className="shell-side-mid">
        <p className="shell-side-big" lang="sa">नियम</p>
        <p className="shell-side-gloss"><i>niyam</i> — a rule kept.</p>
      </div>
      <div className="shell-side-bottom" data-open={open || undefined}>
        <nav id="side-nav" aria-label="Main">
          <ul>
            {LINKS.map(([href, label]) => (
              <li key={href}><Link href={href} aria-current={path === href ? 'page' : undefined}>{label}</Link></li>
            ))}
            <li><a href={GITHUB_URL} target="_blank" rel="noreferrer">GitHub ↗</a></li>
          </ul>
        </nav>
        <p className="shell-side-foot">ETH only · Bloxchain accounts on Base Sepolia</p>
      </div>
    </header>
  );
}
