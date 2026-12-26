// Works out a contract the visitor puts together freely: any mix of inputs, with
// or without exact floats, finished or not. Unlike the finder there is no target
// skin; the question is simply what this contract is worth.

import { type Build, type BuildLine, CONTRACT_MAX } from './build-url';
import {
  type Catalog,
  type ContractShape,
  type Item,
  type Pool,
  type Variant,
  costOf,
  inputVariantsOf,
  outcomesOf,
  poolDisplayName,
  shapesForInputRarity,
} from './catalog';
import { round4, round5 } from './combo';
import { type OutcomeChance, type Slot, constantWearPieces, contractEnvelope, countPools, outcomeDistribution, outcomeWearAt, priceOutcomes, spreadOver } from './contract';
import { VANILLA_WEAR, midpoint, wearFloatRange, wearForFloat } from './float';
import { SLOW_SALES_PER_MONTH } from '../market/pace';
import { RARITY_NAMES, souvenirInputsAllowed } from './rules';
import type { BuildEvaluation, BuildFloatStep, BuildInput, BuildOption } from './types';

// The contract a skin goes into. Covert skins go into the five-item one.
function shapeOf(item: Item, statTrak: boolean): ContractShape | null {
  return shapesForInputRarity(item.rarityId, statTrak)[0] ?? null;
}

// Where an input rolls its outcomes from.
function poolOf(catalog: Catalog, item: Item, shape: ContractShape): Pool | null {
  return (catalog.poolsByItem.get(item.key) ?? []).find((pool) => outcomesOf(pool, shape).length > 0) ?? null;
}

function findVariant(item: Item, line: BuildLine, statTrak: boolean): Variant | null {
  // An exact float decides the wear, whatever wear the line was added with.
  const wear = line.float == null ? line.wear : wearForFloat(line.float);
  return item.variants.find(
    (variant) => variant.wear === wear && variant.isStatTrak === statTrak && variant.isSouvenir === line.souvenir,
  ) ?? null;
}

// Returns closer together than this are one step: a cent here or there is noise.
const SAME_RETURN = 0.02;

// How the return changes with the floats, from the cleanest inputs to the most worn.
function floatSteps(chances: OutcomeChance[], shape: ContractShape, center: number): BuildFloatStep[] {
  const steps: BuildFloatStep[] = [];
  for (const piece of constantWearPieces(chances, { lo: 0, hi: 1 })) {
    const returnCents = Math.round(priceOutcomes(chances, shape, midpoint(piece)).expectedReturnCents);
    const last = steps[steps.length - 1];
    if (last && Math.abs(last.return_cents - returnCents) <= SAME_RETURN * Math.max(last.return_cents, returnCents)) last.range[1] = piece.hi;
    else steps.push({ range: [piece.lo, piece.hi], return_cents: returnCents, current: false });
  }
  const current = steps.find((step) => center <= step.range[1]);
  if (current) current.current = true;
  return steps.map((step) => ({ ...step, range: [round4(step.range[0]), round4(step.range[1])] }));
}

export function evaluateBuild(catalog: Catalog, build: Build): BuildEvaluation {
  const { statTrak } = build;
  const problems: string[] = [];
  const slots: Slot[] = [];
  const inputs: BuildInput[] = [];
  let shape: ContractShape | null = null;

  for (const [lineIndex, line] of build.lines.entries()) {
    const item = catalog.itemBySkinId.get(line.skinId);
    if (!item || item.kind !== 'weapon') {
      problems.push('One skin in this link no longer exists and was left out.');
      continue;
    }
    const own = shapeOf(item, statTrak);
    const pool = own && poolOf(catalog, item, own);
    if (!own || !pool) {
      problems.push(`${item.name} can’t go into a ${statTrak ? 'StatTrak ' : ''}contract.`);
      continue;
    }
    if (shape && shape.inputRarityId !== own.inputRarityId) {
      problems.push(`${item.name} is ${item.rarityName}. Every skin in a contract has to be ${RARITY_NAMES[shape.inputRarityId]}.`);
      continue;
    }
    if (line.souvenir && !souvenirInputsAllowed(statTrak)) {
      problems.push(`Souvenir ${item.name} can’t go into a StatTrak contract.`);
      continue;
    }
    if (line.float != null && (line.float < item.minFloat - 1e-9 || line.float > item.maxFloat + 1e-9)) {
      problems.push(`${item.name} can’t have a float of ${line.float}. It goes from ${item.minFloat.toFixed(2)} to ${item.maxFloat.toFixed(2)}.`);
      continue;
    }
    const variant = findVariant(item, line, statTrak);
    if (!variant) {
      problems.push(`${item.name} doesn’t come in that version and was left out.`);
      continue;
    }

    shape ??= own;
    const quantity = Math.min(line.quantity, shape.size - slots.length);
    if (quantity < line.quantity) problems.push(`A contract takes ${shape.size} skins; the rest were left out.`);
    if (quantity <= 0) continue;
    for (let i = 0; i < quantity; i++) slots.push({ pool, item, variant, float: line.float });

    const range = wearFloatRange(variant.wear, item.minFloat, item.maxFloat);
    inputs.push({
      line: lineIndex,
      skin_id: item.primarySkinId,
      skin_name: item.name,
      image_url: item.imageUrl,
      wear_name: variant.wear,
      is_souvenir: variant.isSouvenir,
      market_hash_name: variant.marketHashName,
      collection_name: poolDisplayName(pool, shape),
      quantity,
      float: line.float,
      float_range: range ? [round5(range.lo), round5(range.hi)] : [item.minFloat, item.maxFloat],
      skin_float_range: [item.minFloat, item.maxFloat],
      price_cents: variant.listingCents,
      total_cents: null,
      cost_checked: false,
      for_sale: variant.asks && variant.asks.length < CONTRACT_MAX ? variant.asks.length : null,
    });
  }

  const size = shape?.size ?? CONTRACT_MAX;
  const base: BuildEvaluation = {
    stattrak: statTrak,
    size,
    filled: slots.length,
    input_rarity_id: shape?.inputRarityId ?? null,
    input_rarity_name: shape ? RARITY_NAMES[shape.inputRarityId] : null,
    inputs,
    problems: [...new Set(problems)],
    cost_cents: 0,
    cost_complete: true,
    cost_checked: true,
    avg_normalized: null,
    result: null,
  };
  if (!shape || slots.length === 0) return base;

  // Copies of one listing split over several lines still climb one order book.
  const used = new Map<string, number>();
  for (const [index, input] of inputs.entries()) {
    const variant = slots.find((slot) => slot.variant.marketHashName === input.market_hash_name)!.variant;
    const before = used.get(input.market_hash_name) ?? 0;
    const upTo = costOf(variant, before + input.quantity);
    const already = before > 0 ? costOf(variant, before) : null;
    used.set(input.market_hash_name, before + input.quantity);
    if (!upTo) {
      base.cost_complete = false;
      base.cost_checked = false;
      continue;
    }
    const cents = upTo.cents - (already?.cents ?? 0);
    inputs[index] = { ...input, total_cents: cents, cost_checked: upTo.checked };
    base.cost_cents += cents;
    base.cost_checked &&= upTo.checked;
  }

  const chances = outcomeDistribution(countPools(slots), shape);
  if (!chances) return base;
  const envelope = contractEnvelope(slots);
  base.avg_normalized = [round5(envelope.lo), round5(envelope.hi)];

  // Several results are possible when only wears are known: price the middle.
  const pieces = constantWearPieces(chances, envelope);
  const center = midpoint(envelope);
  const piece = pieces.find((entry) => center <= entry.hi) ?? pieces[pieces.length - 1];
  const priced = priceOutcomes(chances, shape, midpoint(piece));
  const spread = spreadOver(chances, shape, envelope);

  // Costs and chances only describe a full contract. Until then, scale the cost
  // up to full size so the figures answer "what if the rest is more of the same".
  const cost = (base.cost_cents * size) / slots.length;
  base.result = {
    expected_return_cents: Math.round(priced.expectedReturnCents),
    ev_cents: Math.round(priced.expectedReturnCents - cost),
    ev_range_cents: [Math.round(spread.minReturnCents - cost), Math.round(spread.maxReturnCents - cost)],
    roi_percent: cost > 0 ? Math.round(((priced.expectedReturnCents - cost) / cost) * 1000) / 10 : 0,
    profit_chance: round4(priced.outcomes.reduce((sum, outcome) => sum + ((outcome.netCents ?? 0) > cost ? outcome.probability : 0), 0)),
    full_cost_cents: Math.round(cost),
    float_steps: floatSteps(chances, shape, center),
    outcomes: priced.outcomes
      .map((outcome) => {
        const range = [outcomeWearAt(outcome.item, envelope.lo).float, outcomeWearAt(outcome.item, envelope.hi).float];
        const wears = spread.byItem.get(outcome.item.key)?.wears ?? [outcome.wear];
        return {
          skin_id: outcome.item.primarySkinId,
          skin_name: outcome.item.name,
          image_url: outcome.item.imageUrl,
          rarity_id: outcome.item.rarityId,
          collection_name: outcome.poolName,
          probability: round4(outcome.probability),
          wear: outcome.wear,
          possible_wears: wears,
          float_range: (outcome.wear === VANILLA_WEAR ? null : [round5(range[0]), round5(range[1])]) as [number, number] | null,
          price_cents: outcome.saleCents,
          net_cents: outcome.netCents,
          sold_30d: outcome.variant?.sold30d ?? null,
          is_slow: (outcome.variant?.sold30d ?? Infinity) < SLOW_SALES_PER_MONTH,
          listed: outcome.listed,
        };
      })
      .sort((a, b) => (b.net_cents ?? 0) - (a.net_cents ?? 0)),
  };
  return base;
}

// Skins to pick from: every version that can go in and is for sale.
export function buildOptions(
  catalog: Catalog,
  filters: { statTrak: boolean; rarityId: string | null; matches: (item: Item) => boolean; limit: number },
): { options: BuildOption[]; total: number } {
  const options: BuildOption[] = [];
  for (const item of catalog.items.values()) {
    if (item.kind !== 'weapon' || (filters.rarityId && item.rarityId !== filters.rarityId)) continue;
    const shape = shapeOf(item, filters.statTrak);
    const pool = shape && poolOf(catalog, item, shape);
    if (!shape || !pool || !filters.matches(item)) continue;
    const variants = inputVariantsOf(item, shape);
    if (variants.length === 0) continue;
    options.push({
      skin_id: item.primarySkinId,
      skin_name: item.name,
      image_url: item.imageUrl,
      rarity_id: item.rarityId,
      rarity_name: item.rarityName,
      collection_name: poolDisplayName(pool, shape),
      float_range: [item.minFloat, item.maxFloat],
      versions: variants
        .map((variant) => ({ wear: variant.wear, is_souvenir: variant.isSouvenir, price_cents: variant.listingCents! }))
        .sort((a, b) => a.price_cents - b.price_cents),
    });
  }
  options.sort((a, b) => a.versions[0].price_cents - b.versions[0].price_cents || a.skin_name.localeCompare(b.skin_name));
  return { options: options.slice(0, filters.limit), total: options.length };
}
