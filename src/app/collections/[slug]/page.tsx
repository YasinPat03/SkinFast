import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import ContractList from '@/components/ContractList';
import Price from '@/components/Price';
import SkinImage from '@/components/SkinImage';
import SkinTile, { TileGrid } from '@/components/SkinTile';
import PriceRange from '@/components/PriceRange';
import { BreadcrumbJsonLd } from '@/components/JsonLd';
import { casesOf, findCollection, priceRange, tiersOf } from '@/lib/explore';
import { pluralize } from '@/lib/format';
import { pageMetadata } from '@/lib/page-metadata';
import { rarityTextColor } from '@/lib/skin-display';
import { skinHref, slugOf } from '@/lib/slug';
import { getCollectionTradeups } from '@/lib/tradeup';
import { getCatalog } from '@/lib/tradeup/catalog-db';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const pool = findCollection(await getCatalog(), (await params).slug);
  if (!pool) return { title: 'Collection Not Found | SkinFast' };
  return pageMetadata({
    title: `${pool.name}: Skins and Prices`,
    description: `Every skin in ${pool.name} with live Steam prices, what a full set costs, and the best trade ups with it.`,
    path: `/collections/${slugOf(pool.name)}`,
    image: pool.imageUrl ? { url: pool.imageUrl, alt: pool.name } : null,
  });
}

export default async function CollectionPage({ params }: Props) {
  const catalog = await getCatalog();
  const pool = findCollection(catalog, (await params).slug);
  if (!pool) notFound();

  const tiers = tiersOf(pool.tiers);
  const skins = tiers.flatMap((tier) => tier.items);
  const cheapest = skins.map((item) => priceRange(item)?.[0] ?? null);
  const listed = cheapest.filter((cents) => cents != null);
  const missing = cheapest.length - listed.length;
  const box = casesOf(catalog).find((entry) => entry.id === pool.caseId);
  const contracts = await getCollectionTradeups(pool.id, 5);

  return (
    <div className="flex flex-1 flex-col items-center gap-section p-page">
      <BreadcrumbJsonLd trail={[{ name: 'Collections', path: '/collections' }, { name: pool.name, path: `/collections/${slugOf(pool.name)}` }]} />
      <div className="panel w-full max-w-6xl overflow-clip">
        <div className="flex flex-wrap items-center gap-group p-panel">
          <SkinImage src={pool.imageUrl} width={96} height={96} eager />
          <div className="min-w-0 flex-1 space-y-related">
            <h1 className="font-pixel text-pixel-1 text-balance text-white">{pool.name}</h1>
            <p className="max-w-prose text-base text-pretty text-zinc-300 tabular-nums">
              {listed.length > 0 && <>One of each skin, in its cheapest wear, costs <Price cents={listed.reduce((sum, cents) => sum + cents, 0)} />{missing > 0 && `, without ${pluralize(missing, 'skin')} nobody is selling`}. </>}
              {box && <>Drops from the <Link href={`/cases/${slugOf(box.name)}`} className="text-action">{box.name}</Link>.</>}
            </p>
          </div>
        </div>
        {tiers.map((tier) => (
          <section key={tier.rarityId} aria-labelledby={tier.rarityId}>
            <h2 id={tier.rarityId} className="border-y border-white/10 px-panel py-item text-base font-medium" style={{ color: rarityTextColor(tier.rarityId) }}>{tier.name}</h2>
            <TileGrid>
              {tier.items.map((item) => (
                <SkinTile key={item.key} href={skinHref(item.name)} name={item.name} image={item.imageUrl} rarityId={item.rarityId}>
                  <PriceRange item={item} />
                </SkinTile>
              ))}
            </TileGrid>
          </section>
        ))}
      </div>

      {contracts.length > 0 && (
        <section className="panel w-full max-w-6xl overflow-clip">
          <div className="space-y-related p-panel">
            <h2 className="font-pixel text-pixel-1 text-white">Best trade ups with it</h2>
            <p className="max-w-prose text-base text-pretty text-zinc-300">Contracts that use skins from this collection, some mixed with other collections. Ranked by what you gain on average after Steam’s fees.</p>
          </div>
          <ContractList entries={contracts} />
        </section>
      )}
    </div>
  );
}
