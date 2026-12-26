// What opening a case is worth, and what it takes to unbox one particular skin.
//
// Rarity odds were published in 2017 by Perfect World, Valve's partner in China,
// where the law requires it: 79.92 / 15.98 / 3.20 / 0.64 / 0.26 percent. Those
// are the ratios 625 : 125 : 25 : 5 : 2. Within a rarity every skin is equally
// likely, and one item in ten is StatTrak where the skin has that version.
//
// Wear odds are not published. The figures here come from players' drop logs and
// are the weakest input of the model: a float is drawn in two steps, first a band
// (3 / 24 / 33 / 24 / 16 percent for the five wears), then evenly inside it. The
// result is squeezed into the skin's own float range, so a skin that only goes up
// to 0.5 comes out cleaner.

import type { CaseBox, Item, Variant } from './catalog';
import { VANILLA_WEAR, WEARS, wearFloatRange } from './float';

export const KEY_CENTS = 249;
const STATTRAK_SHARE = 0.1;

const TIER_WEIGHTS: Record<string, number> = {
  rarity_rare_weapon: 625,
  rarity_mythical_weapon: 125,
  rarity_legendary_weapon: 25,
  rarity_ancient_weapon: 5,
};
const RARE_WEIGHT = 2;
export const RARE_TIER = 'rare';

// Chance of each rarity in a case that has all of them, most likely first.
const ALL_WEIGHTS: [string, number][] = [...Object.entries(TIER_WEIGHTS), [RARE_TIER, RARE_WEIGHT]];
const TOTAL_WEIGHT = ALL_WEIGHTS.reduce((sum, [, weight]) => sum + weight, 0);
export const TIER_CHANCES = new Map(ALL_WEIGHTS.map(([tier, weight]) => [tier, weight / TOTAL_WEIGHT]));

const BAND_CHANCE: Record<string, number> = {
  'Factory New': 0.03,
  'Minimal Wear': 0.24,
  'Field-Tested': 0.33,
  'Well-Worn': 0.24,
  'Battle-Scarred': 0.16,
};

// Terminals hold skins like a case does, but you are shown an offer and a price
// instead of paying for a key.
export function isOpenableCase(box: CaseBox): boolean {
  return box.rare.length > 0 && !/Terminal$/.test(box.name);
}

// Chance of each wear for a skin with this float range.
export function wearChances(minFloat: number, maxFloat: number): Map<string, number> {
  const chances = new Map<string, number>();
  const span = maxFloat - minFloat;
  for (const { name } of WEARS) {
    const range = wearFloatRange(name, minFloat, maxFloat);
    if (!range) continue;
    if (span <= 0) return new Map([[name, 1]]);
    // The part of the 0-1 draw that lands in this wear, band by band.
    const lo = (range.lo - minFloat) / span;
    const hi = (range.hi - minFloat) / span;
    let chance = 0;
    for (const band of WEARS) {
      const overlap = Math.min(hi, band.max) - Math.max(lo, band.min);
      if (overlap > 0) chance += (BAND_CHANCE[band.name] * overlap) / (band.max - band.min);
    }
    chances.set(name, chance);
  }
  return chances;
}

export interface CaseDrop {
  item: Item;
  variant: Variant;
  tier: string;
  chance: number;
}

function tiersOf(box: CaseBox): { tiers: [string, Item[], number][]; total: number } {
  const tiers: [string, Item[], number][] = [
    ...[...box.tiers].map(([rarity, items]): [string, Item[], number] => [rarity, items, TIER_WEIGHTS[rarity] ?? 0]),
    [RARE_TIER, box.rare, RARE_WEIGHT],
  ];
  return { tiers, total: tiers.reduce((sum, [, items, weight]) => sum + (items.length > 0 ? weight : 0), 0) };
}

// Chance that one opening gives this item, in any wear and version.
export function chanceOf(box: CaseBox, item: Item): number {
  const { tiers, total } = tiersOf(box);
  return tiers.reduce((sum, [, items, weight]) => (items.includes(item) ? sum + weight / total / items.length : sum), 0);
}

// Every distinct item the case can give, with its chance. The chances of items
// that have never been on the market are included with nothing to sell.
export function caseDrops(box: CaseBox): { drops: CaseDrop[]; missingChance: number } {
  const { tiers, total } = tiersOf(box);
  const drops: CaseDrop[] = [];
  let missingChance = 0;

  for (const [tier, items, weight] of tiers) {
    for (const item of items) {
      // Finish phases count as one item, as they do in contracts (see rules.ts).
      const itemChance = weight / total / items.length;
      const hasStatTrak = item.variants.some((variant) => variant.isStatTrak);
      const wears = item.vanilla ? new Map([[VANILLA_WEAR, 1]]) : wearChances(item.minFloat, item.maxFloat);
      for (const [wear, wearChance] of wears) {
        for (const statTrak of hasStatTrak ? [false, true] : [false]) {
          const kind = hasStatTrak ? (statTrak ? STATTRAK_SHARE : 1 - STATTRAK_SHARE) : 1;
          const chance = itemChance * wearChance * kind;
          const variant = item.variants.find(
            (entry) => entry.wear === wear && entry.isStatTrak === statTrak && !entry.isSouvenir,
          );
          if (variant) drops.push({ item, variant, tier, chance });
          else missingChance += chance;
        }
      }
    }
  }
  return { drops, missingChance };
}

// What each item in the case is worth when it drops, averaged over its wears and
// versions, after Steam's fees.
export function dropValues(box: CaseBox): Map<Item, { chance: number; averageCents: number }> {
  const values = new Map<Item, { chance: number; returnCents: number }>();
  for (const { item, variant, chance } of caseDrops(box).drops) {
    const entry = values.get(item) ?? { chance: 0, returnCents: 0 };
    entry.chance += chance;
    entry.returnCents += (variant.netCents ?? 0) * chance;
    values.set(item, entry);
  }
  return new Map([...values].map(([item, { chance, returnCents }]) => [item, { chance, averageCents: returnCents / chance }]));
}

export interface CaseTierValue {
  tier: string;
  chance: number;
  // What this tier adds to the average return of one opening.
  returnCents: number;
}

export interface CaseValue {
  // Null until the case's price is known.
  costCents: number | null;
  // Average of what the contents sell for after Steam's fees.
  returnCents: number;
  // Return as a share of the cost.
  returnShare: number | null;
  // Chance that one opening brings back more than it cost.
  profitChance: number | null;
  // Half of all openings bring back this much or less.
  medianCents: number;
  tiers: CaseTierValue[];
  // Share of drops with no recorded sale, counted as nothing.
  unpricedChance: number;
}

export function caseValue(box: CaseBox): CaseValue {
  const { drops, missingChance } = caseDrops(box);
  const costCents = box.priceCents == null ? null : box.priceCents + KEY_CENTS;
  const tiers = new Map<string, CaseTierValue>();
  let returnCents = 0;
  let profitChance = 0;
  let unpricedChance = missingChance;

  for (const { variant, tier, chance } of drops) {
    const net = variant.netCents ?? 0;
    if (variant.netCents == null) unpricedChance += chance;
    returnCents += net * chance;
    if (costCents != null && net > costCents) profitChance += chance;
    const entry = tiers.get(tier) ?? { tier, chance: 0, returnCents: 0 };
    entry.chance += chance;
    entry.returnCents += net * chance;
    tiers.set(tier, entry);
  }

  let below = missingChance;
  let medianCents = 0;
  for (const { variant, chance } of [...drops].sort((a, b) => (a.variant.netCents ?? 0) - (b.variant.netCents ?? 0))) {
    below += chance;
    medianCents = variant.netCents ?? 0;
    if (below >= 0.5) break;
  }

  return {
    costCents,
    returnCents,
    returnShare: costCents == null ? null : returnCents / costCents,
    profitChance: costCents == null ? null : profitChance,
    medianCents,
    tiers: [...tiers.values()].sort((a, b) => b.chance - a.chance),
    unpricedChance,
  };
}
