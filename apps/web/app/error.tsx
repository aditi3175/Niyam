'use client'; // error boundaries must be client components

import Link from 'next/link';
import { useEffect } from 'react';

/** Any unexpected render error: one calm line and a way home. The error itself goes to the console, not the page. */
export default function Error({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <main id="main" className="reading quiet">
      <h1>Something went wrong.</h1>
      <p>This page could not be shown. <button type="button" className="linkish" onClick={() => retry()}>Try again</button> or <Link href="/">go home →</Link></p>
    </main>
  );
}
