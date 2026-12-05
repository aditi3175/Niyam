import { NextResponse, type NextRequest } from 'next/server';
import { legacyRedirect } from './app/legacy-links';

/** Permanent redirects for the pre-/scan links (see app/legacy-links.ts). Runs only on / and /provision. */
export function proxy(req: NextRequest) {
  const to = legacyRedirect(req.nextUrl.pathname, req.nextUrl.searchParams);
  return to ? NextResponse.redirect(new URL(to, req.url), 308) : NextResponse.next();
}

export const config = { matcher: ['/', '/provision'] };
