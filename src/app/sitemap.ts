import type { MetadataRoute } from 'next';
import { casesOf, collectionsOf, lastSaleOf, skinPath, weaponPagesOf } from '@/lib/explore';
import { GUIDES } from '@/lib/guides';
import { SITE_URL } from '@/lib/page-metadata';
import { slugOf } from '@/lib/slug';
import { getCatalog } from '@/lib/tradeup/catalog-db';

// Built per request, not at build time: prerendering it made every deploy
// depend on the database being reachable from the build machine, and a bad
// DATABASE_URL on Vercel failed every production deploy from Nov 2026 on.
export const dynamic = 'force-dynamic';

// Google ignores priorities and change frequencies, and trusts dates only while
// they are right. So a date is given just where one is known: the last sale shown.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const catalog = await getCatalog();
  const items = [...catalog.items.values()];
  const page = (path: string, lastModified?: string) => ({ url: `${SITE_URL}${path}`, ...(lastModified && { lastModified }) });

  return [
    ...['', '/tradeups', '/tradeups/build', '/skins', '/cases', '/collections', '/guides'].map((path) => page(path)),
    ...GUIDES.map(({ slug }) => page(`/guides/${slug}`)),
    ...weaponPagesOf(catalog).map(({ slug, name, weapons }) => page(`/skins/${slug}`, lastSaleOf(items.filter((item) => weapons?.includes(item.weaponName) ?? item.weaponName === name)))),
    ...casesOf(catalog).map((box) => page(`/cases/${slugOf(box.name)}`, lastSaleOf([...box.rare, ...[...box.tiers.values()].flat()]))),
    ...collectionsOf(catalog).map((pool) => page(`/collections/${slugOf(pool.name)}`, lastSaleOf([...pool.tiers.values()].flat()))),
    // One per name: the phases of a Doppler are copies of the same page.
    ...items.map((item) => page(skinPath(catalog, item), lastSaleOf([item]))),
  ];
}
