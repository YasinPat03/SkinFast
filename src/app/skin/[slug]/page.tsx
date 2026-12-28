import type { Metadata } from 'next';
import { cache } from 'react';
import Link from 'next/link';
import { isListingStale } from '@/lib/market/freshness';
import { type DataStatus, getDataStatus } from '@/lib/market/status';
import { type NamedEntity, type SkinVariantQuote, loadSkinDetail } from '@/lib/skins';
import { getCatalog } from '@/lib/tradeup/catalog-db';
import { packPools } from '@/lib/tradeup/pools';
import { type UnboxOdds, getTradeupEligibility, getUnboxOdds } from '@/lib/tradeup';
import { notFound, permanentRedirect } from 'next/navigation';
import DataStatusNotice from '@/components/DataStatusNotice';
import DitherGlow from '@/components/DitherGlow';
import JsonLd, { BreadcrumbJsonLd } from '@/components/JsonLd';
import Price, { ConversionNote } from '@/components/Price';
import PriceRefreshButton from '@/components/PriceRefreshButton';
import PriceHistory, { type HistoryVariant } from '@/components/PriceHistory';
import SkinImage from '@/components/SkinImage';
import TradeupPools from '@/components/TradeupPools';
import TradeupResults from '@/components/TradeupResults';
import WearScale from '@/components/WearScale';
import { formatPrice, pluralize, steamListingUrl } from '@/lib/format';
import { findSkin, findWeaponPage, skinPath, weaponHref, weaponTitle } from '@/lib/explore';
import { pageMetadata } from '@/lib/page-metadata';
import { slugOf } from '@/lib/slug';
import { WEAR_ORDER, rarityColor, rarityTextColor, splitSkinName } from '@/lib/skin-display';

// Cache rendered skin pages at the edge for 5 minutes (on-demand ISR, no
// build-time DB access); manual refreshes via POST /api/refresh-price call
// revalidatePath() to bust this page immediately.
export const revalidate = 300;
export const dynamicParams = true;

export function generateStaticParams() {
  return [];
}

// "Apr 23", or "Apr 23, 2025" when the sale was in an earlier year.
function formatSaleDate(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const sameYear = d.getUTCFullYear() === new Date().getUTCFullYear();
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
    timeZone: 'UTC',
  });
}

function timeAgo(date: Date | string | null): string {
  if (!date) return 'never';
  const diff = Date.now() - new Date(date).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${pluralize(mins, 'minute')} ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${pluralize(hours, 'hour')} ago`;
  const days = Math.floor(hours / 24);
  return `${pluralize(days, 'day')} ago`;
}

// A skin lives at an address made from its name. Finish phases (Doppler etc.) share
// that name and its prices, so each phase keeps a page under its id, with its own
// picture, and points search engines to the main one.
const findPage = cache(async (slug: string) => {
  const catalog = await getCatalog();
  const named = findSkin(catalog, slug);
  const item = named ?? catalog.itemBySkinId.get(slug);
  if (!item) return null;
  const id = named ? item.primarySkinId : slug;
  const path = skinPath(catalog, item);
  const detail = await loadSkinDetail(id);
  return detail && { id, path, detail, weapon: findWeaponPage(catalog, slugOf(item.weaponName)), moved: id === item.primarySkinId && path !== `/skin/${slug}` };
});

// "★" marks knives and gloves in the game, but nobody types it.
const plainName = (name: string) => name.replace(/^★ /, '');

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const page = await findPage((await params).slug);
  if (!page) return { title: 'Skin Not Found | SkinFast' };

  const { skin, variants } = page.detail;
  const name = plainName(skin.name);
  const lowest = cheapestListing(variants);
  const kinds = ['every wear', skin.has_stattrak && 'StatTrak', skin.has_souvenir && 'Souvenir'].filter(Boolean).join(', ').replace(/, (?=[^,]*$)/, ' and ');
  return pageMetadata({
    title: `${name} Prices`,
    description: `${lowest ? `From ${formatPrice(lowest.lowest_price_cents)} on Steam. ` : ''}${name} prices in ${kinds}, plus its price history, float range and the trade ups that can give it.`,
    path: page.path,
    image: skin.image_url ? { url: skin.image_url, alt: name } : null,
  });
}

function cheapestListing(variants: SkinVariantQuote[]): SkinVariantQuote | undefined {
  return variants
    .filter((variant) => variant.lowest_price_cents != null)
    .sort((a, b) => a.lowest_price_cents! - b.lowest_price_cents!)[0];
}

export default async function SkinDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const page = await findPage((await params).slug);
  if (!page) notFound();
  // Addresses used to be ids; links to those still arrive in the right place.
  if (page.moved) permanentRedirect(page.path);
  const { id, path, weapon: weaponPage } = page;
  const { skin, variants, collections, crates } = page.detail;

  // Group variants by type: normal, stattrak, souvenir
  const variantTypes = {
    normal: variants.filter((v) => !v.is_stattrak && !v.is_souvenir),
    stattrak: variants.filter((v) => v.is_stattrak),
    souvenir: variants.filter((v) => v.is_souvenir),
  };

  // Determine which columns to show
  const columns = [
    { name: 'Normal', color: 'text-zinc-300', variants: variantTypes.normal },
    ...(skin.has_stattrak ? [{ name: 'StatTrak', color: 'text-orange-300', variants: variantTypes.stattrak }] : []),
    ...(skin.has_souvenir ? [{ name: 'Souvenir', color: 'text-yellow-300', variants: variantTypes.souvenir }] : []),
  ];
  const visibleWears = WEAR_ORDER.filter((wear) => columns.some((column) => getVariantByWear(column.variants, wear)));
  const [weapon, finish] = splitSkinName(skin.name);
  const hasPrices = variants.some(v => v.lowest_price_cents != null || v.last_sold_avg_cents != null);

  // Build a lookup: wear -> variant for each type
  function getVariantByWear(list: SkinVariantQuote[], wear: string): SkinVariantQuote | undefined {
    return list.find((v) => v.wear_name === wear);
  }

  // The oldest listing check among the variants, for the "last updated" display
  const updateTimes = variants.filter((v) => v.updated_at != null).map((v) => new Date(v.updated_at!).getTime());
  const oldestUpdate = updateTimes.length > 0 ? new Date(Math.min(...updateTimes)) : null;

  // Refresh on view when any variant's listing state is old (6h when listed, 24h when not)
  const hasStalePrice = variants.some((v) => isListingStale(v.updated_at, v.lowest_price_cents));

  const [tradeup, unboxOdds, dataStatus] = await Promise.all([
    getTradeupEligibility(id),
    getUnboxOdds(id),
    // The page must still render if the status query fails; the notice then says so.
    getDataStatus().catch((error): DataStatus | null => {
      console.error('[skin page] data status unavailable', error);
      return null;
    }),
  ]);

  // Get available wears for the non-stattrak, non-souvenir variants
  const availableWears = [...new Set(
    variants
      .filter((v) => !v.is_stattrak && !v.is_souvenir)
      .map((v) => v.wear_name)
  )];

  // Wears that currently have an active listing, so the trade up finder can warn when the
  // requested target wear has no live listed price.
  const listedWears = {
    normal: variants
      .filter((v) => !v.is_stattrak && !v.is_souvenir && (v.lowest_price_cents ?? 0) > 0)
      .map((v) => v.wear_name),
    stattrak: variants
      .filter((v) => v.is_stattrak && (v.lowest_price_cents ?? 0) > 0)
      .map((v) => v.wear_name),
  };

  const historyVariants = variants.map((variant): HistoryVariant => ({
    name: variant.market_hash_name,
    wear: variant.wear_name,
    kind: variant.is_souvenir ? 'Souvenir' : variant.is_stattrak ? 'StatTrak' : 'Normal',
    listedCents: variant.lowest_price_cents,
    usualCents: usualPrice(variant),
    sold30d: variant.sold_30d,
  }));

  const lowest = cheapestListing(variants);

  return (
    <div className="flex flex-1 flex-col items-center gap-section p-page">
      <BreadcrumbJsonLd
        trail={[
          { name: 'Skins', path: '/skins' },
          ...(weaponPage ? [{ name: weaponPage.name, path: weaponHref(weaponPage.name) }] : []),
          { name: plainName(skin.name), path },
        ]}
      />
      {/* Search engines reject a product without an offer. */}
      {lowest && (
        <JsonLd
          data={{
            '@type': 'Product',
            name: plainName(skin.name),
            description: `${skin.rarity_name} CS2 skin. Float range ${skin.min_float.toFixed(2)}–${skin.max_float.toFixed(2)}.`,
            image: skin.image_url ?? undefined,
            category: 'Counter-Strike 2 skin',
            offers: {
              '@type': 'Offer',
              price: (lowest.lowest_price_cents! / 100).toFixed(2),
              priceCurrency: 'USD',
              availability: 'https://schema.org/InStock',
              url: steamListingUrl(lowest.market_hash_name),
              seller: { '@type': 'Organization', name: 'Steam Community Market' },
            },
          }}
        />
      )}

      <div className="panel grid w-full max-w-6xl overflow-hidden lg:grid-cols-2">
        <div className="space-y-group p-panel">
          {skin.image_url && (
            <div className="relative -m-panel mb-0 grid place-items-center overflow-hidden p-panel">
              <DitherGlow color={rarityColor(skin.rarity_id)} strength={0.6} className="opacity-45" />
              <SkinImage src={skin.image_url} alt={`${plainName(skin.name)}, a CS2 skin`} width={400} height={300} main className="relative h-auto w-full max-w-64 sm:max-w-sm" />
            </div>
          )}
          <h1 className="text-white">
            {weapon && <span className="block text-lg font-medium text-zinc-300">{weapon}<span className="sr-only"> | </span></span>}
            <span className="block font-pixel text-pixel-1 text-balance sm:text-pixel-2">{finish}</span>
          </h1>
          <p className="text-base font-medium" style={{ color: rarityTextColor(skin.rarity_id) }}>{skin.rarity_name}</p>
          {weaponPage && (
            <p className="text-sm">
              <Link href={weaponHref(weaponPage.name)} prefetch={false} className="text-action inline-flex min-h-11 items-center">All {weaponTitle(weaponPage)}</Link>
            </p>
          )}

          {!visibleWears.includes('Vanilla') && (
            <div className="space-y-related">
              <p className="text-sm text-zinc-300 tabular-nums">Float {skin.min_float.toFixed(2)} to {skin.max_float.toFixed(2)}</p>
              <WearScale min={skin.min_float} max={skin.max_float} />
            </div>
          )}

        </div>

        <div className="flex flex-col gap-group border-white/10 p-panel max-lg:border-t lg:border-l">
          <h2 className="font-pixel text-pixel-1 text-white">Prices</h2>
          {!hasPrices ? (
            <p className="text-base text-zinc-300">Steam has no listings or recent sales for this skin.</p>
          ) : (
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr className="border-b border-white/15">
                  <th scope="col" className="py-item-y pr-related text-left font-medium text-zinc-300">Wear</th>
                  {columns.map((column) => (
                    <th key={column.name} scope="col" className={`py-item-y pl-related text-right font-medium ${column.color}`}>{column.name}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {visibleWears.map((wear) => (
                  <tr key={wear} className="align-top">
                    <th scope="row" className="py-item pr-related text-left text-base font-medium whitespace-nowrap text-zinc-200 max-sm:text-sm max-sm:leading-6">{wear}</th>
                    {columns.map((column) => (
                      <td key={column.name} className="py-item pl-related text-right">
                        <PriceCell variant={getVariantByWear(column.variants, wear)} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <div className="text-sm text-zinc-400">
            {hasPrices && <p>Prices open the listing on Steam. The usual price is the middle of up to 15 recent sales.</p>}
            {hasPrices && <ConversionNote />}
            {oldestUpdate && <p className="mt-bound">Checked {timeAgo(oldestUpdate)}.</p>}
            <PriceRefreshButton key={id} skinId={id} isStale={hasStalePrice} hasPrices={hasPrices} />
          </div>
          {collections.length + crates.length > 0 && (
            <dl className="grid gap-x-section gap-y-group border-t border-white/10 pt-group text-sm sm:grid-cols-2">
              <Source title={collections.length === 1 ? 'Collection' : 'Collections'} items={collections.map((item) => ({ ...item, href: `/collections/${slugOf(item.name)}` }))} />
              <Source title={crates.length === 1 ? 'Case' : 'Cases'} items={crates.map((item) => ({ ...item, href: unboxOdds.has(item.id) ? `/cases/${slugOf(item.name)}` : null }))} />
              <Unboxing odds={[...unboxOdds.values()]} />
            </dl>
          )}
        </div>
      </div>

      {hasPrices && (
        <section className="panel w-full max-w-6xl space-y-group p-panel">
          <h2 className="font-pixel text-pixel-1 text-white">Price history</h2>
          <PriceHistory skinId={id} variants={historyVariants} />
        </section>
      )}

      <section className="panel w-full max-w-6xl space-y-group p-panel">
        <div className="space-y-related">
          <h2 className="font-pixel text-pixel-1 text-white">Trade ups for this skin</h2>
          <p className="max-w-prose text-base text-pretty text-zinc-300">
            {tradeup.eligible
              ? `Trade up ${tradeup.num_inputs_required} ${tradeup.input_rarity_name} skins for a chance at it.`
              : `${tradeup.reason}.`.replace(/\.\.$/, '.')}
          </p>
        </div>
        {tradeup.eligible && (
          <>
            <TradeupResults
              skinId={id}
              skinName={skin.name}
              hasStatTrak={skin.has_stattrak}
              availableWears={availableWears}
              listedWears={listedWears}
              notice={<DataStatusNotice status={dataStatus} />}
            />
            <TradeupPools {...packPools(id, tradeup.collections ?? [])} />
          </>
        )}
      </section>
    </div>
  );
}

function Source({ title, items }: { title: string; items: (NamedEntity & { href: string | null })[] }) {
  if (items.length === 0) return null;
  return (
    <div>
      <dt className="text-zinc-400">{title}</dt>
      <dd className="flex flex-wrap gap-x-group text-zinc-100">
        {items.map((item) => (
          <span key={item.id} className="inline-flex min-h-11 items-center gap-related">
            <SkinImage src={item.image_url} width={28} height={28} />
            {item.href ? (
              <Link href={item.href} prefetch={false} className="inline-flex min-h-11 items-center underline decoration-white/25 underline-offset-4 hover:decoration-violet-300">{item.name}</Link>
            ) : item.name}
          </span>
        ))}
      </dd>
    </div>
  );
}

// Median of recent sales (see history.ts), or the older average until that is known.
function usualPrice(variant: SkinVariantQuote): number | null {
  return variant.usual_price_cents ?? variant.last_sold_avg_cents;
}

// What it takes on average to unbox this skin instead of buying it.
function Unboxing({ odds }: { odds: UnboxOdds[] }) {
  const best = odds.filter((entry) => entry.chance > 0).sort((a, b) => (a.costCents ?? Infinity) - (b.costCents ?? Infinity))[0];
  if (!best) return null;
  return (
    <div className="col-span-full">
      <dt className="text-zinc-400">Unboxing it</dt>
      <dd className="mt-bound max-w-prose text-pretty text-zinc-100">
        One in {Math.round(1 / best.chance).toLocaleString('en-US')} openings, in any wear.
        {best.costCents != null && <> That’s <Price cents={best.costCents / best.chance} as="whole" /> of cases and keys on average.</>}
      </dd>
    </div>
  );
}

function PriceCell({ variant }: { variant: SkinVariantQuote | undefined }) {
  if (!variant) return <span className="text-base text-zinc-500"><span aria-hidden>–</span><span className="sr-only">Doesn’t exist</span></span>;

  const listed = variant.lowest_price_cents;
  const usual = usualPrice(variant);
  const saleDate = formatSaleDate(variant.last_sale_at);
  if (listed == null && usual == null) return <span className="text-sm leading-6 text-zinc-400">No listings or sales</span>;

  return (
    <>
      <a
        href={steamListingUrl(variant.market_hash_name)}
        target="_blank"
        rel="noreferrer"
        className={`text-base font-medium underline decoration-white/25 underline-offset-4 hover:decoration-violet-300 ${listed == null ? 'text-zinc-300' : 'text-white'}`}
      >
        <Price cents={listed ?? usual} />
        <span className="sr-only"> on Steam (opens in a new tab)</span>
      </a>
      <span className="mt-bound flex flex-wrap justify-end gap-x-related text-zinc-400">
        {listed == null ? (
          <>
            <span>Usual price{saleDate ? `, last sold ${saleDate}` : ''}.</span>
            <span className="text-amber-200">None listed</span>
          </>
        ) : (
          <>
            {usual != null && <span>usually <Price cents={usual} /></span>}
            {!!variant.sell_listings && <span>{variant.sell_listings.toLocaleString('en-US')} listed</span>}
          </>
        )}
      </span>
    </>
  );
}
