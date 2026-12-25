// Browsing: every skin, filtered and ranked from the in-memory catalog, so a page
// view costs no database query.

import { parseSkinQuery } from './skin-search';
import type { CaseBox, Catalog, Item, Pool, Variant } from './tradeup/catalog';
import { isOpenableCase } from './tradeup/cases';
import { RARITY_LADDER } from './tradeup/rules';

export const WEAPON_GROUPS: Record<string, string[]> = {
  Rifles: ['AK-47', 'M4A4', 'M4A1-S', 'AUG', 'SG 553', 'FAMAS', 'Galil AR'],
  Snipers: ['AWP', 'SSG 08', 'SCAR-20', 'G3SG1'],
  Pistols: ['Desert Eagle', 'USP-S', 'Glock-18', 'P250', 'Five-SeveN', 'Tec-9', 'CZ75-Auto', 'P2000', 'Dual Berettas', 'R8 Revolver', 'Zeus x27'],
  SMGs: ['MAC-10', 'MP9', 'MP7', 'MP5-SD', 'UMP-45', 'P90', 'PP-Bizon'],
  Heavy: ['Nova', 'XM1014', 'MAG-7', 'Sawed-Off', 'M249', 'Negev'],
};

export type ExploreKind = 'normal' | 'stattrak' | 'souvenir';
export type ExploreSort = 'popular' | 'discount' | 'rising' | 'falling' | 'cheap' | 'expensive';

export interface ExploreFilters {
  query: string;
  // A group from WEAPON_GROUPS, "Knives", "Gloves", or one weapon's name.
  weapon: string;
  rarity: string;
  wear: string;
  kind: ExploreKind;
  minCents: number | null;
  maxCents: number | null;
  sort: ExploreSort;
}

export interface ExploreRow {
  item: Item;
  // The version of the skin that put it in this place.
  variant: Variant;
}

// A price change or a bargain only means something if the skin really trades.
const MIN_MONTHLY_SALES = 10;
const MIN_USUAL_CENTS = 100;

// How far the cheapest listing is under the usual price, as a share of it.
export function discountOf(variant: Variant): number | null {
  if (variant.listingCents == null || variant.saleCents == null) return null;
  if ((variant.sold30d ?? 0) < MIN_MONTHLY_SALES || variant.saleCents < MIN_USUAL_CENTS) return null;
  return 1 - variant.listingCents / variant.saleCents;
}

function trades(variant: Variant): boolean {
  return (variant.sold30d ?? 0) >= MIN_MONTHLY_SALES && (variant.saleCents ?? 0) >= MIN_USUAL_CENTS;
}

// Higher is better; null leaves the version out of this ranking.
const RANK: Record<ExploreSort, (variant: Variant) => number | null> = {
  // Until sale counts are known every skin still has to appear, cheapest last.
  popular: (variant) => (variant.sold30d ?? 0) + Math.min(variant.listingCents ?? 0, 999_999) / 1_000_000,
  discount: (variant) => {
    const discount = discountOf(variant);
    return discount != null && discount > 0 ? discount : null;
  },
  rising: (variant) => (trades(variant) && (variant.change30d ?? 0) > 0 ? variant.change30d : null),
  falling: (variant) => (trades(variant) && (variant.change30d ?? 0) < 0 ? -variant.change30d! : null),
  cheap: (variant) => (variant.listingCents == null ? null : -variant.listingCents),
  expensive: (variant) => variant.listingCents,
};

export function matchesWeapon(item: Item, weapon: string): boolean {
  if (!weapon) return true;
  if (weapon === 'Knives') return item.kind === 'knife';
  if (weapon === 'Gloves') return item.kind === 'glove';
  return WEAPON_GROUPS[weapon]?.includes(item.weaponName) ?? item.weaponName === weapon;
}

export function matchesQuery(query: string): (item: Item) => boolean {
  if (!query.trim()) return () => true;
  const { weapons, patternWords } = parseSkinQuery(query);
  const wanted = weapons?.map((weapon) => weapon.toLowerCase());
  return (item) => {
    const name = item.name.toLowerCase();
    if (wanted && !wanted.some((weapon) => item.weaponName.toLowerCase().includes(weapon))) return false;
    return patternWords.every((word) => name.includes(word));
  };
}

export function exploreSkins(catalog: Catalog, filters: ExploreFilters): ExploreRow[] {
  const rank = RANK[filters.sort];
  const matches = matchesQuery(filters.query);
  const rows: (ExploreRow & { score: number })[] = [];

  for (const item of catalog.items.values()) {
    if (!matchesWeapon(item, filters.weapon) || !matches(item)) continue;
    if (filters.rarity && item.rarityId !== filters.rarity) continue;

    let best: (ExploreRow & { score: number }) | null = null;
    for (const variant of item.variants) {
      if (variant.isStatTrak !== (filters.kind === 'stattrak') || variant.isSouvenir !== (filters.kind === 'souvenir')) continue;
      if (filters.wear && variant.wear !== filters.wear) continue;
      if (filters.minCents != null && (variant.listingCents == null || variant.listingCents < filters.minCents)) continue;
      if (filters.maxCents != null && (variant.listingCents == null || variant.listingCents > filters.maxCents)) continue;
      const score = rank(variant);
      if (score != null && (!best || score > best.score)) best = { item, variant, score };
    }
    if (best) rows.push(best);
  }
  return rows.sort((a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name));
}

// Lowest and highest listing across a skin's normal versions.
export function priceRange(item: Item): [number, number] | null {
  const prices = item.variants.filter((variant) => !variant.isStatTrak && !variant.isSouvenir).flatMap((variant) => variant.listingCents ?? []);
  return prices.length > 0 ? [Math.min(...prices), Math.max(...prices)] : null;
}

// "The Dust 2 Collection" -> "the-dust-2-collection", for addresses.
export function slugOf(name: string): string {
  return name.toLowerCase().replace(/&/g, 'and').replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

// Copies sold in 30 days across a skin's versions; null when none is known.
export function monthlySales(item: Item): number | null {
  const known = item.variants.flatMap((variant) => variant.sold30d ?? []);
  return known.length > 0 ? known.reduce((sum, sold) => sum + sold, 0) : null;
}

// ── Collections and cases ───────────────────────────────────────────

// Best first, as the game lists them.
const TIER_ORDER = ['rarity_contraband_weapon', ...[...RARITY_LADDER].reverse()];

export function tiersOf(tiers: Map<string, Item[]>): { rarityId: string; name: string; items: Item[] }[] {
  return [...tiers]
    .sort((a, b) => TIER_ORDER.indexOf(a[0]) - TIER_ORDER.indexOf(b[0]))
    .map(([rarityId, items]) => ({
      rarityId,
      name: items[0].rarityName,
      items: [...items].sort((a, b) => (priceRange(b)?.[0] ?? 0) - (priceRange(a)?.[0] ?? 0)),
    }));
}

// Most collections in the metadata hold stickers, charms or agents; only the
// ones with skins get a page.
export function collectionsOf(catalog: Catalog): Pool[] {
  return [...catalog.pools.values()].filter((pool) => pool.tiers.size > 0);
}

export function casesOf(catalog: Catalog): CaseBox[] {
  return [...catalog.cases.values()].filter(isOpenableCase);
}

export function findCollection(catalog: Catalog, slug: string): Pool | null {
  return collectionsOf(catalog).find((pool) => slugOf(pool.name) === slug) ?? null;
}

export function findCase(catalog: Catalog, slug: string): CaseBox | null {
  return casesOf(catalog).find((box) => slugOf(box.name) === slug) ?? null;
}
