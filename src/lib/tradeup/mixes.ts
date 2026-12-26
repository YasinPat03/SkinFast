// Finds the best contracts made of different skins, from any number of
// collections.
//
// While no outcome changes wear, every input adds a fixed amount to the result:
// its share of what its own collection returns, minus its price. So for a given
// window of average floats the best contract is the ten copies that add the most
// while their average is certain to stay inside the window. Mixing pays because
// of that condition (a cheap, clean skin makes room for worn copies of a good
// one) and because each extra copy of the same skin costs more.
//
// Every window between two floats where some outcome changes wear is searched.
// Most are ruled out at once by an upper bound: put a price on using up float,
// let every slot take its favourite, and no real contract can beat the total.
// The same bound steers the search through what is left.

import {
  type Catalog,
  type ContractShape,
  type Item,
  type Pool,
  type Variant,
  inputItemsOf,
  inputVariantsOf,
  outcomesOf,
  shapesForInputRarity,
} from './catalog';
import { constantWearPieces, outcomeDistribution, priceOutcomes } from './contract';
import { type Interval, midpoint, wearNormalizedRange } from './float';
import { RARITY_LADDER } from './rules';
import { unitPrices } from '../market/lot';

export interface ContractPart {
  pool: Pool;
  item: Item;
  variant: Variant;
  quantity: number;
}

export interface Mix {
  shape: ContractShape;
  parts: ContractPart[];
}

const EPSILON = 1e-9;
// Steps the search may take in one window. Enough to finish nearly all of them;
// the rest return the best contract found by then.
const MAX_STEPS = 20_000;

interface Option {
  pool: Pool;
  item: Item;
  variant: Variant;
  // The floats a copy can have, as normalized floats.
  lo: number;
  hi: number;
  // Price of the first copy, the second, and so on. May be short of a full contract.
  units: number[];
}

// A stretch of average floats, as positions in `Field.points`, within which no
// outcome of the collection changes wear.
interface Piece {
  from: number;
  to: number;
  // What one input adds to the return; null when an outcome isn't listed or priced.
  share: number | null;
}

interface PoolField {
  options: Option[];
  pieces: Piece[];
  // The piece that covers the step from point i to point i + 1.
  pieceAt: Piece[];
}

interface Field {
  points: number[];
  pools: PoolField[];
}

// Of two inputs from one collection, the first is never worse: at least as
// cheap for every copy, and it fits in every window the other fits in.
function beats(a: Option, b: Option, size: number): boolean {
  return a.units.length >= size && a.units[size - 1] <= b.units[0] && a.lo >= b.lo - EPSILON && a.hi <= b.hi + EPSILON;
}

function readOptions(pool: Pool, shape: ContractShape, wearShare: number): Option[] {
  const options: Option[] = [];
  for (const item of inputItemsOf(pool, shape)) {
    for (const variant of inputVariantsOf(item, shape)) {
      const range = wearNormalizedRange(variant.wear, item.minFloat, item.maxFloat);
      if (!range || variant.listingCents == null) continue;
      const units = variant.asks
        ? unitPrices(variant.listingCents, variant.asks).slice(0, shape.size)
        : new Array<number>(shape.size).fill(variant.listingCents);
      options.push({ pool, item, variant, lo: range.lo, hi: range.lo + wearShare * (range.hi - range.lo), units });
    }
  }
  // Two equal inputs beat each other; the first one stays.
  return options.filter((option, index) =>
    !options.some((other, at) => at !== index && beats(other, option, shape.size) && (at < index || !beats(option, other, shape.size))));
}

function readField(catalog: Catalog, shape: ContractShape, wearShare: number): Field {
  const found: { options: Option[]; pieces: { range: Interval; share: number | null }[] }[] = [];
  const edges: number[] = [];
  for (const pool of catalog.pools.values()) {
    if (outcomesOf(pool, shape).length === 0) continue;
    const options = readOptions(pool, shape, wearShare);
    const chances = outcomeDistribution([[pool, 1]], shape);
    if (options.length === 0 || !chances) continue;
    const pieces = constantWearPieces(chances, { lo: 0, hi: 1 }).map((range) => {
      const priced = priceOutcomes(chances, shape, midpoint(range));
      return { range, share: priced.hasUnlistedOutcomes || priced.hasUnpricedOutcomes ? null : priced.expectedReturnCents / shape.size };
    });
    for (const { range } of pieces) edges.push(range.lo, range.hi);
    found.push({ options, pieces });
  }

  const points: number[] = [];
  for (const edge of edges.sort((a, b) => a - b)) {
    if (points.length === 0 || edge - points[points.length - 1] > EPSILON) points.push(edge);
  }
  const position = (value: number) => {
    let low = 0;
    let high = points.length - 1;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (points[middle] < value - EPSILON) low = middle + 1;
      else high = middle;
    }
    return low;
  };

  return {
    points,
    pools: found.map(({ options, pieces: raw }) => {
      const pieces = raw.map(({ range, share }): Piece => ({ from: position(range.lo), to: position(range.hi), share }));
      return { options, pieces, pieceAt: pieces.flatMap((piece) => new Array<Piece>(piece.to - piece.from).fill(piece)) };
    }),
  };
}

// The inputs that may go into a contract kept inside one window, as columns.
class Candidates {
  readonly options: Option[] = [];
  // What a first copy adds, and how far one copy pushes the average past the
  // top (`over`) or the bottom (`under`) of the window.
  readonly gain: number[] = [];
  readonly over: number[] = [];
  readonly under: number[] = [];

  add(option: Option, gain: number, window: Interval): void {
    this.options.push(option);
    this.gain.push(gain);
    this.over.push(option.hi - window.hi);
    this.under.push(window.lo - option.lo);
  }

  // What the best slot can add when float has these prices. For any prices of 0
  // and up, no contract inside the window averages more than this per slot.
  bound(overPrice: number, underPrice: number): number {
    const { gain, over, under } = this;
    let best = -Infinity;
    for (let i = 0; i < gain.length; i++) {
      const value = gain[i] - overPrice * over[i] - underPrice * under[i];
      if (value > best) best = value;
    }
    return best;
  }
}

const DIRECTIONS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];

// The float prices that give the lowest bound. The bound is convex in them, so
// walking downhill with ever smaller steps finds it. Stops as soon as the bound
// shows there is nothing to gain.
function floatPrices(candidates: Candidates): { bound: number; over: number; under: number } {
  let over = 0;
  let under = 0;
  let bound = candidates.bound(0, 0);
  const scale = Math.max(bound, 1);
  for (let step = scale * 8; step > scale * 0.01 && bound > 0; ) {
    let moved = false;
    for (const [dOver, dUnder] of DIRECTIONS) {
      const nextOver = Math.max(0, over + dOver * step);
      const nextUnder = Math.max(0, under + dUnder * step);
      const value = candidates.bound(nextOver, nextUnder);
      if (value < bound - EPSILON) {
        bound = value;
        over = nextOver;
        under = nextUnder;
        moved = true;
      }
    }
    if (!moved) step /= 2;
  }
  return { bound, over, under };
}

// The contract that gains the most inside the window, or null when none gains.
function bestInWindow(candidates: Candidates, size: number, maxSteps: number): { option: Option; quantity: number }[] | null {
  const prices = floatPrices(candidates);
  if (prices.bound <= 0) return null;

  // An input this far behind can't be part of any contract that gains.
  const cutoff = prices.bound - prices.bound * size;
  const order = candidates.options
    .map((option, i) => ({
      option,
      gain: candidates.gain[i],
      over: candidates.over[i],
      under: candidates.under[i],
      value: candidates.gain[i] - prices.over * candidates.over[i] - prices.under * candidates.under[i],
    }))
    .filter((entry) => entry.value > cutoff - EPSILON)
    .sort((a, b) => b.value - a.value);

  // The most that one slot can still correct from each input on. A contract too
  // far outside the window to be brought back is dropped early.
  const leastOver = new Array<number>(order.length + 1).fill(Infinity);
  const leastUnder = new Array<number>(order.length + 1).fill(Infinity);
  for (let i = order.length - 1; i >= 0; i--) {
    leastOver[i] = Math.min(leastOver[i + 1], order[i].over);
    leastUnder[i] = Math.min(leastUnder[i + 1], order[i].under);
  }

  const quantities = new Array<number>(order.length).fill(0);
  let best = 0;
  let bestQuantities: number[] | null = null;
  let steps = 0;

  // Fill the open slots from input `from` on. `reach` is the bound on the slots
  // filled so far; the open ones can't add more than the next input's value.
  const fill = (from: number, open: number, reach: number, gain: number, over: number, under: number): void => {
    if (steps++ > maxSteps) return;
    if (open === 0) {
      if (gain > best + EPSILON && over <= EPSILON && under <= EPSILON) {
        best = gain;
        bestQuantities = [...quantities];
      }
      return;
    }
    for (let i = from; i < order.length; i++) {
      const entry = order[i];
      if (reach + entry.value * open <= best + EPSILON) return;
      if (over + leastOver[i] * open > EPSILON || under + leastUnder[i] * open > EPSILON) return;
      const { units } = entry.option;
      const most = Math.min(open, units.length);
      let extra = 0; // what later copies cost on top of the first one's price
      for (let copy = 1; copy < most; copy++) extra += units[copy] - units[0];
      for (let quantity = most; quantity > 0; quantity--) {
        quantities[i] = quantity;
        fill(
          i + 1,
          open - quantity,
          reach + entry.value * quantity - extra,
          gain + entry.gain * quantity - extra,
          over + entry.over * quantity,
          under + entry.under * quantity,
        );
        extra -= units[quantity - 1] - units[0];
      }
      quantities[i] = 0;
    }
  };
  fill(0, size, 0, 0, 0, 0);

  return (bestQuantities as number[] | null)?.flatMap((quantity, i) => (quantity > 0 ? [{ option: order[i].option, quantity }] : [])) ?? null;
}

function* windowsOf({ points, pools }: Field): Generator<{ from: number; to: number }> {
  // Without an input that gains by itself there is nothing to build on, so only
  // windows inside such a collection's pieces matter.
  const seen = new Set<number>();
  for (const { pieces, options } of pools) {
    for (const piece of pieces) {
      if (piece.share == null || !options.some((option) => option.units[0] < piece.share!)) continue;
      for (let from = piece.from; from < piece.to; from++) {
        for (let to = from + 1; to <= piece.to; to++) {
          const key = from * points.length + to;
          if (seen.has(key)) continue;
          seen.add(key);
          yield { from, to };
        }
      }
    }
  }
}

// `wearShare` is the part of each input wear's float range that has to work,
// measured from its cleanest end: 1 for contracts that take any copy.
export function findMixes(catalog: Catalog, wearShare = 1, maxSteps = MAX_STEPS): Mix[] {
  const mixes = new Map<string, Mix>();

  for (const rarityId of RARITY_LADDER) {
    for (const shape of shapesForInputRarity(rarityId, false)) {
      const field = readField(catalog, shape, wearShare);
      for (const { from, to } of windowsOf(field)) {
        const window = { lo: field.points[from], hi: field.points[to] };
        const candidates = new Candidates();
        // A window that no collection in it ends at is part of a wider one.
        let startsHere = false;
        let endsHere = false;
        for (const { options, pieceAt } of field.pools) {
          const piece = pieceAt[from];
          if (piece.to < to || piece.share == null) continue;
          startsHere ||= piece.from === from;
          endsHere ||= piece.to === to;
          for (const option of options) candidates.add(option, piece.share - option.units[0], window);
        }
        if (!startsHere || !endsHere) continue;

        const parts = bestInWindow(candidates, shape.size, maxSteps);
        if (!parts || parts.length < 2) continue;
        const key = parts.map(({ option, quantity }) => `${option.variant.marketHashName}x${quantity}`).sort().join('+');
        if (mixes.has(key)) continue;
        mixes.set(key, {
          shape,
          parts: parts
            .map(({ option: { pool, item, variant }, quantity }) => ({ pool, item, variant, quantity }))
            .sort((a, b) => b.quantity - a.quantity || (b.variant.listingCents ?? 0) - (a.variant.listingCents ?? 0)),
        });
      }
    }
  }
  return [...mixes.values()];
}
