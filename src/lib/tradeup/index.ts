// Server entry points for trade-up features: load the catalog, then run the
// pure engine over it.

import { matchesQuery } from '../explore';
import type { Build } from './build-url';
import { buildOptions, evaluateBuild } from './builder';
import type { Catalog } from './catalog';
import { KEY_CENTS, chanceOf, isOpenableCase } from './cases';
import { getCatalog } from './catalog-db';
import { describeEligibility } from './eligibility';
import { evaluateExactContract, findBestTradeups } from './finder';
import { type TradeupLeaderboardFilters, buildLeaderboard, filterLeaderboard } from './leaderboard';
import type {
  BuildEvaluation,
  BuildOption,
  ExactTradeupInput,
  FloatMode,
  TradeupCombo,
  TradeupEligibility,
  TradeupFinderResult,
  TradeupLeaderboardEntry,
  TradeupLeaderboardResult,
  TradeupSort,
} from './types';

export async function findBestTradeup(
  skinId: string,
  wear: string,
  statTrak: boolean,
  sort: TradeupSort = 'cost_per_hit',
  floatMode: FloatMode = 'wear',
): Promise<TradeupFinderResult | { error: string }> {
  return findBestTradeups(await getCatalog(), skinId, wear, statTrak, sort, floatMode);
}

export async function evaluateTradeupContract(
  skinId: string,
  wear: string,
  statTrak: boolean,
  inputs: ExactTradeupInput[],
): Promise<TradeupCombo | { error: string }> {
  return evaluateExactContract(await getCatalog(), skinId, wear, statTrak, inputs);
}

export interface UnboxOdds {
  caseId: string;
  // Chance that one opening gives this skin, in any wear and version.
  chance: number;
  // Case and key together; null until the case's price is known.
  costCents: number | null;
}

// The cases that can give a skin, by case id.
export async function getUnboxOdds(skinId: string): Promise<Map<string, UnboxOdds>> {
  const catalog = await getCatalog();
  const item = catalog.itemBySkinId.get(skinId);
  const odds = new Map<string, UnboxOdds>();
  if (!item) return odds;
  for (const box of catalog.cases.values()) {
    if (!isOpenableCase(box) || !(box.rare.includes(item) || box.tiers.get(item.rarityId)?.includes(item))) continue;
    odds.set(box.id, {
      caseId: box.id,
      chance: chanceOf(box, item),
      costCents: box.priceCents == null ? null : box.priceCents + KEY_CENTS,
    });
  }
  return odds;
}

export async function getTradeupEligibility(skinId: string): Promise<TradeupEligibility> {
  return describeEligibility(await getCatalog(), skinId);
}

// The leaderboard is derived from the catalog, so it is rebuilt exactly when
// the catalog is reloaded and shared by every request in between.
const leaderboards = new WeakMap<Catalog, TradeupLeaderboardEntry[]>();

function leaderboardOf(catalog: Catalog): TradeupLeaderboardEntry[] {
  let entries = leaderboards.get(catalog);
  if (!entries) {
    entries = buildLeaderboard(catalog);
    leaderboards.set(catalog, entries);
  }
  return entries;
}

export async function getTradeupLeaderboard(
  filters: TradeupLeaderboardFilters = {},
): Promise<TradeupLeaderboardResult> {
  return filterLeaderboard(leaderboardOf(await getCatalog()), filters);
}

// The best contracts whose inputs come from one collection.
export async function getCollectionTradeups(collectionId: string, limit: number): Promise<TradeupLeaderboardEntry[]> {
  const entries = leaderboardOf(await getCatalog()).filter((entry) => entry.collection_id === collectionId);
  return filterLeaderboard(entries, { limit }).entries;
}

export async function evaluateContractBuild(build: Build): Promise<BuildEvaluation> {
  return evaluateBuild(await getCatalog(), build);
}

const OPTIONS_LIMIT = 30;

// Finds inputs by skin name or by collection name.
export async function findBuildOptions({ query, rarityId, statTrak }: {
  query: string;
  rarityId: string | null;
  statTrak: boolean;
}): Promise<{ options: BuildOption[]; total: number }> {
  const catalog = await getCatalog();
  const matchesName = matchesQuery(query);
  const text = query.trim().toLowerCase();
  return buildOptions(catalog, {
    statTrak,
    rarityId,
    limit: OPTIONS_LIMIT,
    matches: (item) =>
      matchesName(item) ||
      (catalog.poolsByItem.get(item.key) ?? []).some((pool) => pool.name.toLowerCase().includes(text)),
  });
}
