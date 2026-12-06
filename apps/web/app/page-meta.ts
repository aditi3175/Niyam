import type { Metadata } from 'next';
import { alt, size } from './opengraph-image';

/** The site's one link-preview image (app/opengraph-image.tsx). A page's own openGraph replaces the root's, image included. */
const image = { url: '/opengraph-image', ...size, alt };

/** A sub-page's title and description, used for its tab, its search snippet and its share preview alike. */
export function pageMeta(title: string, description: string): Metadata {
  const full = `${title} · Niyam`;
  return {
    title,
    description,
    openGraph: { type: 'website', siteName: 'Niyam', title: full, description, images: [image] },
    twitter: { card: 'summary_large_image', title: full, description, images: [image] },
  };
}
