'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

/**
 * Scroll reveal for every `[data-reveal]` element. Content is visible without JavaScript: elements are only hidden
 * once this has mounted (html.motion), and each is shown as it scrolls into view.
 */
export function Motion() {
  const path = usePathname();
  useEffect(() => {
    const root = document.documentElement;
    // Reduced motion: never hide anything; every element simply shows.
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { root.classList.remove('motion'); return; }
    // Anything already on screen is marked shown before hiding starts, so first paint never blanks it.
    document.querySelectorAll('[data-reveal]').forEach((el) => { if (el.getBoundingClientRect().top < innerHeight) el.classList.add('in'); });
    root.classList.add('motion');
    const io = new IntersectionObserver(
      (es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }),
      { rootMargin: '0px 0px -15% 0px' },
    );
    const scan = () => document.querySelectorAll('[data-reveal]:not(.in)').forEach((el) => io.observe(el));
    scan();
    const mo = new MutationObserver(scan);
    mo.observe(document.body, { childList: true, subtree: true });
    return () => { io.disconnect(); mo.disconnect(); };
  }, [path]);
  return null;
}
