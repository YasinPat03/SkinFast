import type { Metadata } from 'next';
import Link from 'next/link';
import SkinImage from '@/components/SkinImage';
import { TileGrid } from '@/components/SkinTile';
import { collectionsOf, monthlySales, tiersOf } from '@/lib/explore';
import { pluralize } from '@/lib/format';
import { pageMetadata } from '@/lib/page-metadata';
import { rarityColor } from '@/lib/skin-display';
import { slugOf } from '@/lib/slug';
import type { Pool } from '@/lib/tradeup/catalog';
import { getCatalog } from '@/lib/tradeup/catalog-db';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = pageMetadata({
  title: 'All CS2 Skin Collections and Prices',
  description: 'Every CS2 collection with skins in it: live prices, what a full set costs, and the best trade ups from each one.',
  path: '/collections',
});

const shortName = (pool: Pool) => pool.name.replace(/^The | Collection$/g, '');
const skinsIn = (pool: Pool) => [...pool.tiers.values()].flat();

export default async function CollectionsPage() {
  const collections = collectionsOf(await getCatalog())
    .map((pool) => ({ pool, skins: skinsIn(pool), sold: skinsIn(pool).reduce((sum, item) => sum + (monthlySales(item) ?? 0), 0) }))
    .sort((a, b) => shortName(a.pool).localeCompare(shortName(b.pool), 'en', { numeric: true }));

  return (
    <div className="flex flex-1 flex-col items-center p-page">
      <div className="panel w-full max-w-6xl overflow-clip">
        <div className="space-y-related border-b border-white/10 p-panel">
          <h1 className="font-pixel text-pixel-1 text-white">CS2 collections</h1>
          <p className="max-w-prose text-base text-pretty text-zinc-300">
            A trade up gives you a skin from the same collections you put in. Open one to see its skins and the best contracts from it.
          </p>
        </div>
        <TileGrid>
          {collections.map(({ pool, skins, sold }) => (
            <li key={pool.id}>
              <Link href={`/collections/${slugOf(pool.name)}`} prefetch={false} className="group/tile flex h-full items-center gap-sibling p-card text-sm text-zinc-400 tabular-nums hover:bg-white/5 focus-visible:-outline-offset-2 max-sm:flex-col max-sm:items-start">
                <SkinImage src={pool.imageUrl} width={56} height={56} />
                <span className="w-full min-w-0 flex-1 space-y-bound">
                  <span className="block text-base font-medium text-white group-hover/tile:underline">{shortName(pool)}</span>
                  <span className="block">{pluralize(skins.length, 'skin')}</span>
                  {sold > 0 && <span className="block">{sold.toLocaleString('en-US')} sold a month</span>}
                  {/* How many skins it has of each rarity, best on the left. */}
                  <span aria-hidden className="flex h-2 w-full">
                    {tiersOf(pool.tiers).map((tier) => (
                      <span key={tier.rarityId} className="border-zinc-950 not-last:border-r" style={{ background: rarityColor(tier.rarityId), flexGrow: tier.items.length }} />
                    ))}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </TileGrid>
      </div>
    </div>
  );
}
