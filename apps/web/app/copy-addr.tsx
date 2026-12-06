'use client';
import { useState } from 'react';

/** A small button that copies a full address to the clipboard, next to wherever the full address is shown. */
export function CopyAddr({ a }: { a: string }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(a); setDone(true); setTimeout(() => setDone(false), 1500); } catch { /* no clipboard access: the address stays selectable */ }
  };
  return (
    <button type="button" className="copy-addr" onClick={() => void copy()} aria-label={`Copy address ${a}`} title="Copy address">
      {done ? 'Copied' : 'Copy'}
    </button>
  );
}
