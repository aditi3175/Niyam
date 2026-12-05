'use client';

import { useEffect } from 'react';

/**
 * Step groups start closed. When the URL names a group (#bypass), a step (#3b) or a step row (#step-3b), open
 * it, and the row's Details, then scroll it into view. Runs on load, on hashchange and on in-page link clicks.
 */
export function HashOpen() {
  useEffect(() => {
    const go = () => {
      const h = decodeURIComponent(location.hash.slice(1));
      if (!h) return;
      const el = document.getElementById(h) ?? document.getElementById(`step-${h}`);
      if (!el) return;
      for (let d = el.closest('details'); d; d = d.parentElement?.closest('details') ?? null) d.open = true;
      if (el instanceof HTMLDetailsElement) el.open = true;
      el.querySelector<HTMLDetailsElement>(':scope > details.sr-more')?.setAttribute('open', '');
      el.scrollIntoView({ block: 'start' });
    };
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element).closest?.('a[href^="#"]');
      if (a && a.getAttribute('href') === location.hash) setTimeout(go, 0); // same hash: no hashchange fires
    };
    go();
    window.addEventListener('hashchange', go);
    document.addEventListener('click', onClick);
    return () => { window.removeEventListener('hashchange', go); document.removeEventListener('click', onClick); };
  }, []);
  return null;
}
