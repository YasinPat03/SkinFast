import type { MetadataRoute } from 'next';
import sql from '@/lib/db';
import { casesOf, collectionsOf, slugOf } from '@/lib/explore';
import { getCatalog } from '@/lib/tradeup/catalog-db';

// Built per request, not at build time: prerendering it made every deploy
// depend on the database being reachable from the build machine, and a bad
// DATABASE_URL on Vercel failed every production deploy from Nov 2026 on.
export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://skinfast.app';

  // Static pages
  const staticPages: MetadataRoute.Sitemap = [
    {
      url: baseUrl,
      changeFrequency: 'daily',
      priority: 1.0,
    },
    {
      url: `${baseUrl}/tradeups`,
      changeFrequency: 'daily',
      priority: 0.9,
    },
    ...['/skins', '/cases', '/collections', '/tradeups/build'].map((path) => ({
      url: `${baseUrl}${path}`,
      changeFrequency: 'daily' as const,
      priority: 0.8,
    })),
  ];

  const catalog = await getCatalog();
  const browsePages: MetadataRoute.Sitemap = [
    ...casesOf(catalog).map((box) => `/cases/${slugOf(box.name)}`),
    ...collectionsOf(catalog).map((pool) => `/collections/${slugOf(pool.name)}`),
  ].map((path) => ({ url: `${baseUrl}${path}`, changeFrequency: 'daily', priority: 0.8 }));

  // All skin pages
  const skins = await sql<{ id: string }[]>`SELECT id FROM skins`;
  const skinPages: MetadataRoute.Sitemap = skins.map((skin) => ({
    url: `${baseUrl}/skin/${skin.id}`,
    changeFrequency: 'weekly' as const,
    priority: 0.7,
  }));

  return [...staticPages, ...browsePages, ...skinPages];
}
