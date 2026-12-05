'use client';

import { useEffect } from 'react';

const GAP = 10; // chip to card
const EDGE = 12; // card to screen edge
const HOST = '.step details, details.pop-host';

/**
 * One step card open at a time; closes on outside click, Escape or ×. The card is placed against the viewport
 * (position: fixed): below its chip when it fits, otherwise above, never under the sticky header and never off
 * either side. It follows its chip while the page scrolls.
 */
export function StepPops() {
  useEffect(() => {
    const open = () => [...document.querySelectorAll<HTMLDetailsElement>(HOST)].filter((d) => d.open);
    const closeAll = (except?: Element | null) => open().forEach((d) => d !== except && (d.open = false));

    const place = (d: HTMLDetailsElement) => {
      const pop = d.querySelector<HTMLElement>('.pop');
      const chip = d.querySelector('summary');
      if (!pop || !chip) return;
      const c = chip.getBoundingClientRect();
      const head = document.querySelector('.site-head')?.getBoundingClientRect().bottom ?? 0;
      const top0 = Math.max(0, head) + EDGE;
      const vw = document.documentElement.clientWidth;
      const vh = window.innerHeight;
      const w = pop.offsetWidth;
      const h = pop.offsetHeight;
      const left = Math.min(Math.max(EDGE, c.left), vw - w - EDGE);
      const below = vh - EDGE - (c.bottom + GAP);
      const above = c.top - GAP - top0;
      const up = h > below && above > below;
      const top = up ? Math.max(top0, c.top - GAP - h) : Math.min(c.bottom + GAP, Math.max(top0, vh - EDGE - h));
      pop.classList.toggle('up', up);
      pop.style.left = `${left}px`;
      pop.style.top = `${top}px`;
      // arrow points at the chip's middle, kept inside the card's rounded corners
      pop.style.setProperty('--ax', `${Math.min(Math.max(14, c.left + c.width / 2 - left - 6), w - 26)}px`);
    };
    const placeOpen = () => open().forEach(place);

    const onClick = (e: MouseEvent) => {
      const t = e.target as Element;
      if (t.closest('[data-close]')) { e.preventDefault(); closeAll(); return; }
      closeAll(t.closest(HOST));
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeAll(); };
    const onToggle = (e: Event) => {
      const d = e.target as HTMLDetailsElement;
      if (!d.matches?.(HOST) || !d.open) return;
      closeAll(d);
      place(d);
    };
    document.addEventListener('click', onClick);
    document.addEventListener('keydown', onKey);
    document.addEventListener('toggle', onToggle, true);
    window.addEventListener('scroll', placeOpen, { passive: true });
    window.addEventListener('resize', placeOpen);
    return () => {
      document.removeEventListener('click', onClick);
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('toggle', onToggle, true);
      window.removeEventListener('scroll', placeOpen);
      window.removeEventListener('resize', placeOpen);
    };
  }, []);
  return null;
}
