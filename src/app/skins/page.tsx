import type { ReactNode } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { QuestionMark } from 'trazo-stickers';
import ExploreFilters, { type SelectOptions } from '@/components/ExploreFilters';
import Price from '@/components/Price';
import SkinTile, { TileGrid } from '@/components/SkinTile';
import WeaponLinks from '@/components/WeaponLinks';
import { type ExploreKind, type ExploreRow, type ExploreSort, WEAPON_GROUPS, discountOf, exploreSkins, findWeaponPage, weaponHref } from '@/lib/explore';
import { type ExploreValues, exploreHref } from '@/lib/explore-url';
import { formatSignedPercent, pluralize } from '@/lib/format';
import { pageMetadata } from '@/lib/page-metadata';
import { WEAR_ORDER, shortWear } from '@/lib/skin-display';
import { skinHref, slugOf } from '@/lib/slug';
import type { Catalog } from '@/lib/tradeup/catalog';
import { getCatalog } from '@/lib/tradeup/catalog-db';
import { RARITY_NAMES } from '@/lib/tradeup/rules';

const PAGE_SIZE = 48;

const SOLD_OFTEN = <>Only skins that sell at least 10 times a month and usually cost <Price cents={100} as="short" /> or more.</>;

const SORTS: Record<ExploreSort, { label: string; note: ReactNode }> = {
  popular: { label: 'Most sold', note: 'Ranked by copies sold in the last 30 days.' },
  discount: { label: 'Furthest below usual price', note: <>Cheapest listing against the middle of up to 15 recent sales. {SOLD_OFTEN}</> },
  rising: { label: 'Rising the most', note: <>This week’s price against the same week a month ago. {SOLD_OFTEN}</> },
  falling: { label: 'Falling the most', note: <>This week’s price against the same week a month ago. {SOLD_OFTEN}</> },
  cheap: { label: 'Lowest price', note: 'Ranked by the cheapest listing on Steam.' },
  expensive: { label: 'Highest price', note: 'Ranked by the cheapest listing on Steam.' },
};
const KINDS: Record<ExploreKind, string> = { normal: 'Normal', stattrak: 'StatTrak', souvenir: 'Souvenir' };

const OPTIONS: Record<'weapon' | 'rarity' | 'wear' | 'kind' | 'sort', SelectOptions> = {
  weapon: [
    { value: '', label: 'All weapons' },
    ...['Knives', 'Gloves', ...Object.keys(WEAPON_GROUPS)].map((group) => ({ value: group, label: group === 'Heavy' ? 'Heavy weapons' : group })),
    ...Object.entries(WEAPON_GROUPS).flatMap(([group, weapons]) => weapons.map((weapon) => ({ value: weapon, label: weapon, group }))),
  ],
  rarity: [{ value: '', label: 'Any rarity' }, ...Object.entries(RARITY_NAMES).reverse().map(([value, label]) => ({ value, label }))],
  wear: [{ value: '', label: 'Any wear' }, ...WEAR_ORDER.map((wear) => ({ value: wear, label: wear }))],
  kind: Object.entries(KINDS).map(([value, label]) => ({ value: value === 'normal' ? '' : value, label })),
  sort: Object.entries(SORTS).map(([value, { label }]) => ({ value: value === 'popular' ? '' : value, label })),
};

type Params = Partial<Record<keyof ExploreValues | 'page', string | string[]>>;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? '';

function toCents(text: string): number | null {
  const amount = Number(text);
  return text.trim() && Number.isFinite(amount) && amount >= 0 ? Math.round(amount * 100) : null;
}

// Only values the menus offer, so an edited link still shows something sensible.
function readValues(params: Params): ExploreValues {
  const known = (key: keyof typeof OPTIONS) => (OPTIONS[key].some(({ value }) => value === first(params[key])) ? first(params[key]) : '');
  return {
    q: first(params.q).slice(0, 100),
    weapon: known('weapon'), rarity: known('rarity'), wear: known('wear'), kind: known('kind'), sort: known('sort'),
    min: first(params.min), max: first(params.max),
  };
}

function rowsFor(catalog: Catalog, values: ExploreValues): ExploreRow[] {
  return exploreSkins(catalog, {
    query: values.q,
    weapon: values.weapon,
    rarity: values.rarity,
    wear: values.wear,
    kind: (values.kind || 'normal') as ExploreKind,
    minCents: toCents(values.min),
    maxCents: toCents(values.max),
    sort: (values.sort || 'popular') as ExploreSort,
  });
}

function pageOf(rows: ExploreRow[], params: Params): { page: number; pages: number } {
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  return { pages, page: Math.min(pages, Math.max(1, Number.parseInt(first(params.page), 10) || 1)) };
}

// Every page of the full list is a page of its own to search engines. A weapon has
// a better page to send them to, and any other filter is a view of the full list.
export async function generateMetadata({ searchParams }: { searchParams: Promise<Params> }): Promise<Metadata> {
  const params = await searchParams;
  const { weapon, ...others } = readValues(params);
  const isPlain = Object.values(others).every((value) => !value.trim());
  const catalog = await getCatalog();
  const weaponPage = isPlain && weapon ? findWeaponPage(catalog, slugOf(weapon)) : null;
  const { page } = isPlain && !weapon ? pageOf(rowsFor(catalog, readValues(params)), params) : { page: 1 };
  return pageMetadata({
    title: `All CS2 Skins and Prices${page > 1 ? `, Page ${page}` : ''}`,
    description: 'Every CS2 skin with live Steam prices. Sort by what sells most, what’s rising or falling, and what’s listed below its usual price.',
    path: weaponPage ? weaponHref(weaponPage.name) : exploreHref({}, page),
  });
}

export default async function SkinsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const values = readValues(params);
  const sort = (values.sort || 'popular') as ExploreSort;
  const catalog = await getCatalog();
  const rows = rowsFor(catalog, values);
  const hasCounts = rows.some((row) => row.variant.sold30d != null);
  const note = sort === 'popular' && rows.length > 0 && !hasCounts ? 'Sale counts are still coming in. Until then, the highest price comes first.' : SORTS[sort].note;
  // Right after the counts were added there are none to rank by.
  const needsCounts = rows.length === 0 && ['discount', 'rising', 'falling'].includes(sort) &&
    ![...catalog.items.values()].some((item) => item.variants.some((variant) => variant.sold30d != null));
  const { page, pages } = pageOf(rows, params);
  const shown = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <div className="flex flex-1 flex-col items-center p-page">
      <div className="panel group/board w-full max-w-6xl overflow-clip">
        <div className="space-y-section p-panel">
          <div className="space-y-related">
            <h1 className="font-pixel text-pixel-1 text-white">CS2 skins</h1>
            <p className="max-w-prose text-base text-pretty text-zinc-300">{note}</p>
          </div>
          <ExploreFilters applied={values} options={OPTIONS} />
        </div>

        {shown.length === 0 ? (
          <div className="flex flex-col items-center gap-group border-t border-white/10 px-panel py-region text-center">
            <QuestionMark size={96} />
            <p className="max-w-prose text-base text-balance text-zinc-200">
              {needsCounts ? 'Sale counts are still coming in, so there’s nothing to rank yet. Try another order.' : 'No skins match. Try fewer filters.'}
            </p>
            <Link href="/skins" className="secondary-action">Show all skins</Link>
          </div>
        ) : (
          <div className="border-t border-white/10 transition-opacity duration-150 group-has-[[data-pending]]/board:opacity-50">
            <TileGrid>
              {shown.map((row, index) => (
                <SkinTile
                  key={row.item.key}
                  href={skinHref(row.item.name)}
                  name={row.item.name}
                  image={row.item.imageUrl}
                  rarityId={row.item.rarityId}
                  eager={index < 8}
                >
                  <Figures row={row} sort={sort} />
                </SkinTile>
              ))}
            </TileGrid>
            <nav aria-label="Pages" className="flex flex-wrap items-center justify-between gap-related border-t border-white/10 px-panel py-item text-sm text-zinc-300 tabular-nums">
              <p>{pluralize(rows.length, 'skin')}{pages > 1 && `, page ${page} of ${pages}`}</p>
              <div className="flex gap-related">
                {page > 1 && <Link href={exploreHref(values, page - 1)} className="secondary-action">Previous</Link>}
                {page < pages && <Link href={exploreHref(values, page + 1)} className="secondary-action">Next</Link>}
              </div>
            </nav>
          </div>
        )}
        <WeaponLinks catalog={catalog} />
      </div>
    </div>
  );
}

function Figures({ row: { variant }, sort }: { row: ExploreRow; sort: ExploreSort }) {
  const { listingCents, saleCents, sold30d, change30d } = variant;
  const discount = discountOf(variant);
  return (
    <>
      <span className="flex flex-wrap items-baseline justify-between gap-x-related">
        <span className="text-base font-medium text-white">{listingCents == null ? 'None listed' : <Price cents={listingCents} />}</span>
        <span className="text-zinc-400"><abbr title={variant.wear} className="no-underline">{shortWear(variant.wear)}</abbr></span>
      </span>
      {sort === 'discount' && discount != null && <span className="block text-green-400">{Math.round(discount * 100)}% below <Price cents={saleCents} /></span>}
      {(sort === 'rising' || sort === 'falling') && change30d != null && (
        <span className={`block ${change30d >= 0 ? 'text-green-400' : 'text-red-400'}`}>{formatSignedPercent(change30d)} in a month</span>
      )}
      {sort !== 'discount' && sort !== 'rising' && sort !== 'falling' && saleCents != null && <span className="block">usually <Price cents={saleCents} /></span>}
      {sold30d != null && <span className="block text-zinc-400">{sold30d.toLocaleString('en-US')} sold a month</span>}
    </>
  );
}
