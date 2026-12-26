// Contracts worth making, ranked: every one made of a single listing repeated (10x
// for a standard contract, 5x for a knife/glove one), and the best ones that mix
// different skins, from any number of collections (mixes.ts).
//
// An input wear covers a range of floats, and an outcome can change wear (and
// price) inside that range. Instead of guessing one float per wear, the floats a
// contract can have are cut into pieces within which no outcome changes wear.
// Every piece is an exact statement: "with input floats between X and Y, these
// are the outcomes and this is the EV". A contract that needs no cutting is
// reported as "any float".

import {
  type Catalog,
  type ContractShape,
  costOf,
  inputVariantsOf,
  outcomesOf,
  poolDisplayName,
  shapesForInputRarity,
} from './catalog';
import { SLOW_SALES_PER_MONTH } from '../market/pace';
import { round4, round5 } from './combo';
import { type OutcomeChance, constantWearPieces, outcomeDistribution, priceOutcomes } from './contract';
import { type Interval, midpoint, outputFloat, wearNormalizedRange, width } from './float';
import { type ContractPart, findMixes } from './mixes';
import type {
  FloatMode,
  LeaderboardInputs,
  LeaderboardSort,
  TradeupLeaderboardEntry,
  TradeupLeaderboardInput,
  TradeupLeaderboardOutcome,
  TradeupLeaderboardResult,
} from './types';

// Pieces narrower than this many float units are not worth listing: nobody can
// reliably buy ten items inside such a sliver.
const MIN_PIECE_FLOAT_WIDTH = 0.005;

// A mix that needs specific floats has to work for at least the cleaner half of
// every input wear. There are endless mixes of slivers, and nobody can buy them.
const MIX_WEAR_SHARE = 0.5;

const EPSILON = 1e-9;

// A contract with everything that doesn't depend on the exact floats.
interface Draft {
  id: string;
  shape: ContractShape;
  chances: OutcomeChance[];
  parts: { part: ContractPart; range: Interval; cents: number; checked: boolean }[];
  // Every average float the contract can have, and its pieces.
  envelope: Interval;
  pieces: Interval[];
}

// Null when it can't be made: too few copies for sale, or nothing can come out.
function draftOf(id: string, shape: ContractShape, contract: ContractPart[], known?: OutcomeChance[]): Draft | null {
  const chances = known ?? outcomeDistribution(contract.map(({ pool, quantity }) => [pool, quantity]), shape);
  if (!chances) return null;

  const parts: Draft['parts'] = [];
  let envelope = { lo: 0, hi: 0 };
  for (const part of contract) {
    const range = wearNormalizedRange(part.variant.wear, part.item.minFloat, part.item.maxFloat);
    const lot = costOf(part.variant, part.quantity);
    if (!range || !lot) return null;
    parts.push({ part, range, ...lot });
    envelope.lo += (range.lo * part.quantity) / shape.size;
    envelope.hi += (range.hi * part.quantity) / shape.size;
  }
  if (parts.length === 1) envelope = parts[0].range; // exact, without rounding
  return { id, shape, chances, parts, envelope, pieces: constantWearPieces(chances, envelope) };
}

// The contract for average floats inside one of its pieces. Null when an outcome
// isn't listed or has no recorded sale there: such a contract is left out rather
// than shown with a skewed EV.
function entryOf(draft: Draft, pieceIndex: number): TradeupLeaderboardEntry | null {
  const { shape, chances, parts, envelope, pieces } = draft;
  const piece = pieces[pieceIndex];
  const priced = priceOutcomes(chances, shape, midpoint(piece));
  if (priced.hasUnlistedOutcomes || priced.hasUnpricedOutcomes) return null;

  // Copies that all sit this far into their own wear average out inside the piece.
  const depth = (point: number) => (width(envelope) > EPSILON ? (point - envelope.lo) / width(envelope) : 0);
  const inputs = parts.map(({ part: { pool, item, variant, quantity }, range, cents, checked }): TradeupLeaderboardInput => {
    const floatAt = (t: number) => round5(item.minFloat + (range.lo + t * width(range)) * (item.maxFloat - item.minFloat));
    return {
      skin_id: item.primarySkinId,
      skin_name: item.name,
      weapon_name: item.weaponName,
      image_url: item.imageUrl,
      wear_name: variant.wear,
      market_hash_name: variant.marketHashName,
      collection_id: pool.id,
      collection_name: poolDisplayName(pool, shape),
      quantity,
      price_cents: variant.listingCents!,
      total_cents: cents,
      cost_checked: checked,
      is_souvenir: variant.isSouvenir,
      wear_float_range: [floatAt(0), floatAt(1)],
      required_float_range: pieces.length === 1 ? [floatAt(0), floatAt(1)] : [floatAt(depth(piece.lo)), floatAt(depth(piece.hi))],
    };
  });

  const outcomes = priced.outcomes
    .map((outcome): TradeupLeaderboardOutcome => ({
      skin_id: outcome.item.primarySkinId,
      skin_name: outcome.item.name,
      weapon_name: outcome.item.weaponName,
      image_url: outcome.item.imageUrl,
      probability: round4(outcome.probability),
      float_range: outcome.item.vanilla
        ? [0, 0]
        : [
            round5(outputFloat(piece.lo, outcome.item.minFloat, outcome.item.maxFloat)),
            round5(outputFloat(piece.hi, outcome.item.minFloat, outcome.item.maxFloat)),
          ],
      expected_wear: outcome.wear,
      price_cents: outcome.saleCents!,
      net_cents: outcome.netCents!,
      sold_30d: outcome.variant?.sold30d ?? null,
    }))
    .sort((a, b) => b.net_cents - a.net_cents);

  const totalCost = parts.reduce((sum, { cents }) => sum + cents, 0);
  const ev = Math.round(priced.expectedReturnCents - totalCost);
  const chanceOf = (matches: (outcome: (typeof priced.outcomes)[number]) => boolean) =>
    round4(priced.outcomes.reduce((sum, outcome) => (matches(outcome) ? sum + outcome.probability : sum), 0));

  return {
    id: `${draft.id}:${pieceIndex}`,
    contract_type: shape.kind,
    num_inputs: shape.size,
    any_float: pieces.length === 1,
    inputs,
    collections: [...new Map(inputs.map(({ collection_id: id, collection_name: name }) => [id, { id, name }])).values()],
    total_cost_cents: totalCost,
    cost_checked: parts.every(({ checked }) => checked),
    expected_return_cents: Math.round(priced.expectedReturnCents),
    ev_cents: ev,
    roi_percent: totalCost > 0 ? Math.round((ev / totalCost) * 10000) / 100 : 0,
    profit_chance: chanceOf((outcome) => outcome.netCents! > totalCost),
    slow_chance: chanceOf((outcome) => (outcome.variant?.sold30d ?? Infinity) < SLOW_SALES_PER_MONTH),
    outcome_count: outcomes.length,
    best_outcome_price_cents: outcomes[0]?.price_cents ?? 0,
    outcomes,
  };
}

function singleSkinEntries(catalog: Catalog): TradeupLeaderboardEntry[] {
  const entries: TradeupLeaderboardEntry[] = [];
  for (const pool of catalog.pools.values()) {
    if (pool.excluded) continue;
    for (const [inputRarityId, items] of pool.tiers) {
      for (const shape of shapesForInputRarity(inputRarityId, false)) {
        if (outcomesOf(pool, shape).length === 0) continue;
        const chances = outcomeDistribution([[pool, shape.size]], shape);
        if (!chances) continue;
        for (const item of items) {
          for (const variant of inputVariantsOf(item, shape)) {
            const draft = draftOf(
              `${shape.kind}:${pool.id}:${variant.marketHashName}`,
              shape,
              [{ pool, item, variant, quantity: shape.size }],
              chances,
            );
            draft?.pieces.forEach((piece, index) => {
              const floats = width(piece) * (item.maxFloat - item.minFloat);
              if (draft.pieces.length > 1 && floats < MIN_PIECE_FLOAT_WIDTH) return;
              const entry = entryOf(draft, index);
              if (entry) entries.push(entry);
            });
          }
        }
      }
    }
  }
  return entries;
}

// Mixes are only listed when they pay: there is no end to the ones that don't.
function mixedEntries(catalog: Catalog, wearShare: number): TradeupLeaderboardEntry[] {
  return findMixes(catalog, wearShare).flatMap(({ shape, parts }) => {
    const id = parts.map(({ variant, quantity }) => `${quantity}x${variant.marketHashName}`).join('+');
    const draft = draftOf(`${shape.kind}:${id}`, shape, parts);
    if (!draft) return [];
    // The piece the search aimed at: the one that holds the cleaner part of every wear.
    const { envelope, pieces } = draft;
    const top = envelope.lo + wearShare * width(envelope);
    const index = pieces.findIndex((piece) => piece.lo <= envelope.lo + EPSILON && piece.hi >= top - EPSILON);
    const entry = index === -1 ? null : entryOf(draft, index);
    return entry && entry.ev_cents > 0 ? [entry] : [];
  });
}

// In 'wear' mode, mixes that need specific floats are not searched for, which
// saves most of the work. Single-skin contracts always come with all their pieces.
export function buildLeaderboard(catalog: Catalog, floatMode: FloatMode = 'specific'): TradeupLeaderboardEntry[] {
  const entries = [
    ...singleSkinEntries(catalog),
    ...mixedEntries(catalog, 1),
    ...(floatMode === 'specific' ? mixedEntries(catalog, MIX_WEAR_SHARE) : []),
  ];
  // Both searches can end up at the same mix.
  return [...new Map(entries.map((entry) => [entry.id, entry])).values()]
    .sort((a, b) => b.ev_cents - a.ev_cents || a.total_cost_cents - b.total_cost_cents);
}

export interface TradeupLeaderboardFilters {
  minCostCents?: number;
  maxCostCents?: number;
  limit?: number;
  // 'wear' (default) keeps only entries that hold for any float in the wear.
  floatMode?: FloatMode;
  sort?: LeaderboardSort;
  inputs?: LeaderboardInputs;
}

// Ties fall back to the incoming order, which is by expected value.
const SORT_VALUE: Record<Exclude<LeaderboardSort, 'ev'>, (entry: TradeupLeaderboardEntry) => number> = {
  roi: (entry) => entry.roi_percent,
  chance: (entry) => entry.profit_chance,
};

const DEFAULT_LIMIT = 40;
export const MAX_LIMIT = 100;

// Copies two contracts have in common.
function sharedCopies(a: TradeupLeaderboardEntry, b: TradeupLeaderboardEntry): number {
  let shared = 0;
  for (const input of a.inputs) {
    const other = b.inputs.find((candidate) => candidate.market_hash_name === input.market_hash_name);
    if (other) shared += Math.min(input.quantity, other.quantity);
  }
  return shared;
}

// Swapping a copy or two makes a new mix that is nearly the old one. Of mixes
// that share more than half their copies with something ranked above them, only
// the higher one stays. Contracts of one skin always stay.
function dropLookalikes(ranked: TradeupLeaderboardEntry[]): TradeupLeaderboardEntry[] {
  const byInput = new Map<string, TradeupLeaderboardEntry[]>();
  return ranked.filter((entry) => {
    if (entry.inputs.length > 1) {
      const rivals = new Set(entry.inputs.flatMap((input) => byInput.get(input.market_hash_name) ?? []));
      for (const rival of rivals) {
        if (sharedCopies(entry, rival) > entry.num_inputs / 2) return false;
      }
    }
    for (const { market_hash_name: name } of entry.inputs) {
      const using = byInput.get(name);
      if (using) using.push(entry);
      else byInput.set(name, [entry]);
    }
    return true;
  });
}

export function filterLeaderboard(
  entries: TradeupLeaderboardEntry[],
  { minCostCents = 0, maxCostCents, limit = DEFAULT_LIMIT, floatMode = 'wear', sort = 'ev', inputs = 'all' }: TradeupLeaderboardFilters = {},
): TradeupLeaderboardResult {
  const bounded = Math.max(1, Math.min(limit, MAX_LIMIT));
  const filtered = entries.filter(
    (entry) =>
      (floatMode === 'specific' || entry.any_float) &&
      (inputs === 'all' || (inputs === 'mixed') === entry.inputs.length > 1) &&
      entry.total_cost_cents >= minCostCents && (maxCostCents == null || entry.total_cost_cents <= maxCostCents),
  );
  if (sort !== 'ev') {
    const value = SORT_VALUE[sort];
    filtered.sort((a, b) => value(b) - value(a));
  }
  const ranked = dropLookalikes(filtered);
  return { entries: ranked.slice(0, bounded), total_matches: ranked.length };
}
