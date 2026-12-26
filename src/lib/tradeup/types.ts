// Shapes sent to the browser by the trade-up API routes. Types only, so client
// components can import this file without pulling in server code.

// How the chosen input wears relate to the requested output wear:
//   any      - every float those wears can have lands the requested wear
//   specific - only some floats do; the buyer has to pick items by float
//   miss     - no float those wears can have lands the requested wear
export type FloatFit = 'any' | 'specific' | 'miss';

export type FloatSource = 'wear_assumption' | 'exact';

// Which contracts the finder and leaderboard offer:
//   wear     - only contracts that hold for every float the input wears allow,
//              so any listing of those wears will do (the default)
//   specific - also contracts that rely on picking inputs by float
export type FloatMode = 'wear' | 'specific';

export type TradeupSort = 'cost_per_hit' | 'ev';

// How the leaderboard is ordered: by expected value, by that value as a share
// of the cost, or by the chance that the result sells for more than it cost.
export type LeaderboardSort = 'ev' | 'roi' | 'chance';

// Which contracts the leaderboard shows: every kind, those made of one skin
// repeated, or those that mix different ones.
export type LeaderboardInputs = 'all' | 'single' | 'mixed';

export interface TradeupGroupedInput {
  skin_id: string;
  skin_name: string;
  weapon_name: string;
  wear_name: string;
  // Lowest active Steam listing for this exact variant.
  price_cents: number;
  is_souvenir: boolean;
  collection_id: string;
  collection_name: string;
  market_hash_name: string;
  image_url: string | null;
  quantity: number;
  // Cost of all `quantity` copies together.
  total_cents: number;
  // True when that comes from the price of each copy in Steam's order book;
  // false when every copy is assumed to cost the lowest price.
  cost_checked: boolean;
  // True when this input's collection cannot produce the target: a cheaper
  // filler that lowers the target chance and adds its own outcomes to the pool.
  cannot_produce_target: boolean;
}

export interface TradeupConcreteInput {
  slot: number;
  skin_id: string;
  skin_name: string;
  weapon_name: string;
  wear_name: string;
  price_cents: number;
  is_souvenir: boolean;
  collection_id: string;
  collection_name: string;
  market_hash_name: string;
  image_url: string | null;
  min_float: number;
  max_float: number;
  // The floats this skin can have in this wear.
  wear_float_range: [number, number];
  // Exact float when the user supplied one; otherwise a float inside the wear
  // that makes the contract land the requested wear (or the middle of the wear
  // when any float works).
  input_float: number;
  normalized_float: number;
  float_source: FloatSource;
}

export interface TradeupOutcomeEvaluation {
  skin_id: string;
  skin_name: string;
  weapon_name: string;
  collection_name: string;
  probability: number;
  // What exactly `expected_wear` usually sells for; null when there is no sale
  // on record (counted as $0 in EV).
  price_cents: number | null;
  // What the seller keeps of that after Steam's fees.
  net_cents: number | null;
  // Copies sold in the last 30 days; null when not known yet.
  sold_30d: number | null;
  last_sale_at: string | null;
  image_url: string | null;
  is_target: boolean;
  // False when exactly this variant (expected_wear) has no active Steam listing.
  has_active_listing: boolean;
  expected_float: number;
  expected_wear: string;
  // Every wear this outcome can come out in across the floats that still land
  // the request. More than one entry means its price depends on the floats.
  possible_wears: string[];
  // The possible wears that have no active listing / no sale on record.
  unlisted_wears: string[];
  unpriced_wears: string[];
}

export interface TradeupCombo {
  rank: number;
  float_fit: FloatFit;
  inputs: TradeupGroupedInput[];
  concrete_inputs: TradeupConcreteInput[];
  total_cost_cents: number;
  // True when every input's cost was read from the order book.
  cost_checked: boolean;
  // Chance of the requested skin in the requested wear.
  probability: number;
  // Chance of the requested skin in any wear.
  target_skin_probability: number;
  target_matches_requested_wear: boolean;
  // total cost / probability: what one hit costs on average. Null when the
  // contract cannot land the requested wear.
  cost_per_attempt_cents: number | null;
  ev_cents: number;
  // Lowest and highest EV across the floats that still land the request.
  ev_range_cents: [number, number];
  avg_normalized_float: number;
  // Average normalized floats the chosen wears can produce.
  possible_avg_normalized: [number, number];
  // Average normalized floats that land the requested wear with these wears;
  // null when none do.
  required_avg_normalized: [number, number] | null;
  // Share of the possible float range that lands the requested wear (1 = any).
  float_tolerance: number;
  float_source: FloatSource;
  requires_specific_floats: boolean;
  all_outcomes: TradeupOutcomeEvaluation[];
  // True when some outcome, in some wear it can come out in, has no active
  // listing / no sale on record.
  has_unlisted_outcomes: boolean;
  has_unpriced_outcomes: boolean;
}

export interface RequestedWearInfo {
  // False when no purchasable combination of input wears can land the wear.
  reachable: boolean;
  // True when at least one option lands the wear whatever the input floats.
  any_float_option: boolean;
  // True when at least one option lands the wear for some input floats only.
  // Those options are listed in 'specific' float mode.
  specific_float_option: boolean;
  // The requested wear's float window clamped to the skin's float range; null
  // when the skin does not exist in that wear.
  output_float_range: [number, number] | null;
  // The average normalized input float that lands inside that window.
  avg_normalized_range: [number, number] | null;
}

export interface TradeupFinderResult {
  requested_wear: RequestedWearInfo;
  sort: TradeupSort;
  float_mode: FloatMode;
  target: {
    skin_id: string;
    skin_name: string;
    weapon_name: string;
    wear: string;
    is_stattrak: boolean;
    // Lowest active listing for the requested variant; null when unlisted.
    price_cents: number | null;
    has_active_listing: boolean;
    // What the requested variant usually sells for, before fees.
    last_sold_cents: number | null;
    image_url: string | null;
  };
  tradeups: TradeupCombo[];
  // How many input combinations were examined, for transparency.
  combinations_checked: number;
}

export interface ExactTradeupInput {
  skin_id: string;
  collection_id: string;
  market_hash_name: string;
  input_float: number;
}

export interface TradeupEligibility {
  eligible: boolean;
  reason?: string;
  input_rarity_id?: string;
  input_rarity_name?: string;
  input_type?: 'standard' | 'gold';
  num_inputs_required?: number;
  collections?: {
    id: string;
    name: string;
    image_url: string | null;
    // Only skins with an active Steam listing: unlisted skins are never inputs.
    input_skins: {
      id: string;
      name: string;
      image_url: string | null;
      cheapest_price_cents: number;
      cheapest_is_souvenir: boolean;
    }[];
    // Input-rarity skins hidden because none of their variants is listed.
    unlisted_input_count: number;
    output_skins: {
      id: string;
      name: string;
      image_url: string | null;
      // Cheapest usual price across normal wears; null when unknown.
      cheapest_price_cents: number | null;
      // False when no normal (non-souvenir) wear of this skin is listed.
      has_active_listing: boolean;
      // Skin ids folded into this outcome (finish phases share one entry).
      alias_ids: string[];
    }[];
  }[];
}

export interface TradeupLeaderboardOutcome {
  skin_id: string;
  skin_name: string;
  weapon_name: string;
  image_url: string | null;
  probability: number;
  // Outcome float range across the entry's input float range.
  float_range: [number, number];
  expected_wear: string;
  // What expected_wear usually sells for; every outcome shown has a price.
  price_cents: number;
  // What the seller keeps of that after Steam's fees.
  net_cents: number;
  sold_30d: number | null;
}

export interface TradeupLeaderboardInput {
  skin_id: string;
  skin_name: string;
  weapon_name: string;
  image_url: string | null;
  wear_name: string;
  market_hash_name: string;
  collection_id: string;
  collection_name: string;
  quantity: number;
  // Lowest active listing, and the cost of all `quantity` copies.
  price_cents: number;
  total_cents: number;
  cost_checked: boolean;
  is_souvenir: boolean;
  // The floats this skin can have in this wear.
  wear_float_range: [number, number];
  // The floats the entry's figures hold for when every copy stays inside its own
  // range. Equal to wear_float_range when any copy of this wear will do.
  required_float_range: [number, number];
}

export interface TradeupLeaderboardEntry {
  id: string;
  contract_type: 'standard' | 'gold';
  num_inputs: number;
  // True when the figures hold for any copy of the listed wears.
  any_float: boolean;
  // The skins to buy, most copies first. One for a contract of a single skin.
  inputs: TradeupLeaderboardInput[];
  // Where they come from; the case for knife and glove contracts.
  collections: { id: string; name: string }[];
  total_cost_cents: number;
  // True when the cost is the sum of the actual listings, read from the order
  // books; false when copies of some input are assumed to cost the lowest price.
  cost_checked: boolean;
  // Average return after Steam's fees.
  expected_return_cents: number;
  ev_cents: number;
  roi_percent: number;
  // Combined probability of the outcomes that bring in more than the total cost
  // after fees.
  profit_chance: number;
  // Combined probability of outcomes that sell less than once a week.
  slow_chance: number;
  outcome_count: number;
  best_outcome_price_cents: number;
  outcomes: TradeupLeaderboardOutcome[];
}

export interface TradeupLeaderboardResult {
  entries: TradeupLeaderboardEntry[];
  total_matches: number;
}

// ── Contract builder ────────────────────────────────────────────────

export interface BuildInput {
  // Which line of the request this is; unusable lines are left out.
  line: number;
  skin_id: string;
  skin_name: string;
  image_url: string | null;
  wear_name: string;
  is_souvenir: boolean;
  market_hash_name: string;
  collection_name: string;
  quantity: number;
  float: number | null;
  // The floats this skin can have in this wear, and in any wear.
  float_range: [number, number];
  skin_float_range: [number, number];
  // Lowest active listing; null when nothing is listed.
  price_cents: number | null;
  // Cost of all copies on this line; null when that many are not for sale.
  total_cents: number | null;
  cost_checked: boolean;
  // Copies for sale, when fewer than a full contract; null when there are plenty
  // or the order book has not been read.
  for_sale: number | null;
}

// A range of average floats (each measured from 0 to 1 inside its skin's own
// range) over which the contract returns about the same.
export interface BuildFloatStep {
  range: [number, number];
  return_cents: number;
  // The contract as it stands lies in this range.
  current: boolean;
}

export interface BuildOutcome {
  skin_id: string;
  skin_name: string;
  image_url: string | null;
  rarity_id: string;
  collection_name: string;
  probability: number;
  wear: string;
  possible_wears: string[];
  // Null for unpainted knives, which have no float to speak of.
  float_range: [number, number] | null;
  price_cents: number | null;
  net_cents: number | null;
  sold_30d: number | null;
  is_slow: boolean;
  listed: boolean;
}

export interface BuildEvaluation {
  stattrak: boolean;
  size: number;
  filled: number;
  input_rarity_id: string | null;
  input_rarity_name: string | null;
  inputs: BuildInput[];
  // What had to be left out, and why.
  problems: string[];
  cost_cents: number;
  // False when some input is not for sale in the number asked for.
  cost_complete: boolean;
  cost_checked: boolean;
  avg_normalized: [number, number] | null;
  // Figures for a full contract; while slots are open, as if the rest were
  // filled in the same proportions.
  result: {
    expected_return_cents: number;
    ev_cents: number;
    ev_range_cents: [number, number];
    roi_percent: number;
    profit_chance: number;
    full_cost_cents: number;
    float_steps: BuildFloatStep[];
    outcomes: BuildOutcome[];
  } | null;
}

export interface BuildOption {
  skin_id: string;
  skin_name: string;
  image_url: string | null;
  rarity_id: string;
  rarity_name: string;
  collection_name: string;
  float_range: [number, number];
  versions: { wear: string; is_souvenir: boolean; price_cents: number }[];
}
