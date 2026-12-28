import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BreadcrumbJsonLd } from '@/components/JsonLd';
import Price from '@/components/Price';
import PriceRange from '@/components/PriceRange';
import SkinTile, { TileGrid } from '@/components/SkinTile';
import { WeaponLink } from '@/components/WeaponLinks';
import { type WeaponPage, findWeaponPage, priceRange, tiersOf, weaponHref, weaponPagesOf, weaponTitle } from '@/lib/explore';
import { exploreHref } from '@/lib/explore-url';
import { formatPrice, pluralize } from '@/lib/format';
import { pageMetadata } from '@/lib/page-metadata';
import { rarityTextColor } from '@/lib/skin-display';
import { skinHref } from '@/lib/slug';
import type { Catalog, Item } from '@/lib/tradeup/catalog';
import { getCatalog } from '@/lib/tradeup/catalog-db';

type Props = { params: Promise<{ weapon: string }> };

const EAGER_TILES = 4;

// Every skin of one weapon by rarity, or every weapon of a group.
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const catalog = await getCatalog();
  const page = findWeaponPage(catalog, (await params).weapon);
  if (!page) return { title: 'Weapon Not Found | SkinFast' };
  const items = itemsOf(catalog, page.name, page.weapons);
  const { cheapest } = extremes(items);
  const name = page.weapons ? weaponTitle(page).toLowerCase().replace('smg', 'SMG') : `${page.name} skins`;
  return pageMetadata({
    title: page.weapons ? `All CS2 ${weaponTitle(page).replace(/\bskins\b/, 'Skins').replace('weapon', 'Weapon')} and Prices` : `${page.name} Skins: Every CS2 Finish and Price`,
    description: `All ${items.length} CS2 ${name} with live Steam prices${cheapest ? `, from ${formatPrice(cheapest.cents)}` : ''}. See what each one costs in every wear and how much it sells.`,
    path: weaponHref(page.name),
  });
}

export default async function WeaponSkinsPage({ params }: Props) {
  const catalog = await getCatalog();
  const page = findWeaponPage(catalog, (await params).weapon);
  if (!page) notFound();

  const items = itemsOf(catalog, page.name, page.weapons);
  const { cheapest, dearest } = extremes(items);
  const siblings = weaponPagesOf(catalog).filter((other) => other.group === page.group && !other.weapons && other.name !== page.name);
  const isRare = page.group === 'Knives' || page.group === 'Gloves';

  return (
    <div className="flex flex-1 flex-col items-center p-page">
      <BreadcrumbJsonLd
        trail={[
          { name: 'Skins', path: '/skins' },
          ...(page.weapons ? [] : [{ name: page.group, path: weaponHref(page.group) }]),
          { name: page.name, path: weaponHref(page.name) },
        ]}
      />
      <div className="panel w-full max-w-6xl overflow-clip">
        <div className="space-y-related p-panel">
          <h1 className="font-pixel text-pixel-1 text-balance text-white">{weaponTitle(page)}</h1>
          <p className="max-w-prose text-base text-pretty text-zinc-300 tabular-nums">
            {items.length === 1 ? 'There is one' : `There are ${items.length.toLocaleString('en-US')}`} in CS2.
            {cheapest && dearest && cheapest.item !== dearest.item && <> The cheapest on Steam is <SkinLink item={cheapest.item} /> at <Price cents={cheapest.cents} />. The dearest is <SkinLink item={dearest.item} />, from <Price cents={dearest.cents} />.</>}
          </p>
          <p className="text-sm">
            <Link
              href={exploreHref(isRare && !page.weapons ? { weapon: page.group, q: page.name } : { weapon: page.name })}
              className="text-action inline-flex min-h-11 items-center"
            >
              Filter and sort them
            </Link>
          </p>
        </div>

        {page.weapons ? <Weapons catalog={catalog} page={page} /> : <Skins items={items} />}

        {siblings.length > 0 && !page.weapons && (
          <nav aria-labelledby="more" className="space-y-related border-t border-white/10 p-panel text-sm">
            <h2 id="more" className="text-base font-medium text-white">Other {page.group === 'SMGs' ? 'SMGs' : page.group === 'Heavy' ? 'heavy weapons' : page.group.toLowerCase()}</h2>
            <p className="flex flex-wrap gap-x-group">
              {siblings.map(({ name }) => <WeaponLink key={name} name={name} className="text-zinc-300" />)}
            </p>
          </nav>
        )}
      </div>
    </div>
  );
}

function itemsOf(catalog: Catalog, name: string, weapons: string[] | null): Item[] {
  const wanted = new Set(weapons ?? [name]);
  return [...catalog.items.values()].filter((item) => wanted.has(item.weaponName));
}

// The skins with the lowest and the highest starting price.
function extremes(items: Item[]) {
  const priced = items
    .flatMap((item) => {
      const range = priceRange(item);
      return range ? [{ item, cents: range[0] }] : [];
    })
    .sort((a, b) => a.cents - b.cents);
  return { cheapest: priced[0], dearest: priced.at(-1) };
}

function SkinLink({ item }: { item: Item }) {
  return <Link href={skinHref(item.name)} prefetch={false} className="text-action">{item.name.replace(/^★ /, '')}</Link>;
}

function Skins({ items }: { items: Item[] }) {
  const byRarity = new Map<string, Item[]>();
  for (const item of items) byRarity.set(item.rarityId, [...(byRarity.get(item.rarityId) ?? []), item]);
  return tiersOf(byRarity).map((tier, index) => (
    <section key={tier.rarityId} aria-labelledby={tier.rarityId}>
      <h2 id={tier.rarityId} className="border-y border-white/10 px-panel py-item text-base font-medium" style={{ color: rarityTextColor(tier.rarityId) }}>{tier.name}</h2>
      <TileGrid>
        {tier.items.map((item, place) => (
          <SkinTile key={item.key} href={skinHref(item.name)} name={item.name} image={item.imageUrl} rarityId={item.rarityId} eager={index === 0 && place < EAGER_TILES}>
            <PriceRange item={item} />
          </SkinTile>
        ))}
      </TileGrid>
    </section>
  ));
}

// A group's weapons, each shown by its dearest skin.
function Weapons({ catalog, page }: { catalog: Catalog; page: WeaponPage }) {
  return (
    <div className="border-t border-white/10">
      <TileGrid>
        {page.weapons!.map((weapon, place) => {
          const items = itemsOf(catalog, weapon, null);
          const { cheapest, dearest } = extremes(items);
          const shown = dearest?.item ?? items[0];
          return (
            <SkinTile key={weapon} href={weaponHref(weapon)} label={pluralize(items.length, 'skin')} name={weapon} image={shown.imageUrl} rarityId={shown.rarityId} eager={place < EAGER_TILES}>
              <span className="block text-base font-medium text-white">{cheapest ? <>from <Price cents={cheapest.cents} /></> : 'None listed'}</span>
            </SkinTile>
          );
        })}
      </TileGrid>
    </div>
  );
}
