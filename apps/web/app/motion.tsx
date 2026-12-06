'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

/** Blocks on every page that rise in as they scroll into view (besides anything marked data-reveal). */
const AUTO = [
  '.page-hero', '.doc-head', '.reading > h1', '.fig-head', '.pv', '.pv-all', '.hiw > section', '.hiw-out li', '.hiw-chips li',
  '.hiw-scope', '.read-end', '.step-chips li', 'details.step-group', '.clock-list li', '.safe-col', '.pc', '.pstep', '.acct-box',
  '.start-card', '.prov-strip', '.lookalike', '.rbd', '.fort-list li', '.refused-box li',
  '.home .powered', '.home .trust', '.home-agent', '.home .scope', '.roles-form', '.prov-sign',
].join(', ');

/**
 * Scroll reveal for `[data-reveal]` and the AUTO blocks. Content is visible without JavaScript: elements are only
 * hidden once this has mounted (html.motion), and only below the fold. Anything already on screen is never hidden or
 * faded: it settles in place with a small move (the settle keyframes are transform-only).
 */
export function Motion() {
  const path = usePathname();
  useEffect(() => {
    const root = document.documentElement;
    // Reduced motion: never hide anything; every element simply shows.
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { root.classList.remove('motion'); return; }
    const tag = () => document.querySelectorAll<HTMLElement>(AUTO).forEach((el) => {
      if (el.hasAttribute('data-reveal')) return;
      el.setAttribute('data-reveal', '');
      // stagger among siblings (the CSS caps it at 150 ms)
      const sibs = el.parentElement ? [...el.parentElement.children].filter((c) => c.matches(AUTO)) : [];
      if (!el.style.getPropertyValue('--d')) el.style.setProperty('--d', String(Math.max(0, sibs.indexOf(el))));
    });
    tag();
    // Anything already on screen is shown before hiding starts, and settles in place instead of appearing.
    document.querySelectorAll('[data-reveal]').forEach((el) => {
      if (el.getBoundingClientRect().top < innerHeight) el.classList.add('in', 'settle');
    });
    root.classList.add('motion');
    const io = new IntersectionObserver(
      (es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }),
      { rootMargin: '0px 0px -10% 0px' },
    );
    const scan = () => { tag(); document.querySelectorAll('[data-reveal]:not(.in)').forEach((el) => io.observe(el)); };
    scan();
    const mo = new MutationObserver(scan);
    mo.observe(document.body, { childList: true, subtree: true });
    return () => { io.disconnect(); mo.disconnect(); };
  }, [path]);
  return null;
}
