// What search engines and link previews are told about a page. Every page uses
// this, so none falls back to the home page's title or picture.

import type { Metadata } from 'next';

export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://skinfast.app';
export const SITE_NAME = 'SkinFast';

const SHARE_IMAGE = { url: '/share.png', width: 1200, height: 630, alt: 'SkinFast: CS2 skin prices and trade ups' };

export function pageMetadata({ title, description, path, image }: {
  // Without the site's name, which is added here.
  title: string;
  description: string;
  // The one address search engines should list this page under.
  path: string;
  // A picture of what the page is about. Without one, the site's own is used.
  image?: { url: string; alt: string } | null;
}): Metadata {
  const fullTitle = `${title} | ${SITE_NAME}`;
  const images = [image ?? SHARE_IMAGE];
  return {
    title: fullTitle,
    description,
    alternates: { canonical: path },
    openGraph: { siteName: SITE_NAME, type: 'website', locale: 'en_US', title: fullTitle, description, url: path, images },
    twitter: { card: image ? 'summary' : 'summary_large_image', title: fullTitle, description, images },
  };
}
