import assert from 'node:assert/strict';
import test from 'node:test';
import { type Catalog, type CatalogRows, buildCatalog } from '../src/lib/tradeup/catalog';
import { contractMakeup, contractName } from '../src/lib/tradeup/describe';
import { WEARS } from '../src/lib/tradeup/float';
import { buildLeaderboard, filterLeaderboard } from '../src/lib/tradeup/leaderboard';
import { contractHref, decodeBuild } from '../src/lib/tradeup/build-url';
import { evaluateBuild } from '../src/lib/tradeup/builder';
import type { TradeupLeaderboardEntry } from '../src/lib/tradeup/types';
import { skin } from './helpers/catalog-fixture';

const isMix = (entry: TradeupLeaderboardEntry) => entry.inputs.length > 1;

// Four collections with random prices and float ranges, seeded so a failure repeats.
function randomCatalog(seed: number): Catalog {
  let state = seed;
  const random = () => (state = (state * 16807) % 2147483647) / 2147483647;
  const between = (lo: number, hi: number) => lo + Math.floor(random() * (hi - lo + 1));
  const rows: CatalogRows = { skins: [], collections: [], collectionSkins: [], crates: [], crateSkins: [], variants: [] };
  const add = (collection: string, id: string, rarity: string, min: number, max: number, wears: readonly string[], price: () => number, asks: boolean) => {
    rows.skins.push(skin(id, `AK-47 | ${id}`, rarity, min, max));
    rows.collectionSkins.push({ collection_id: collection, skin_id: id, rarity_id: rarity });
    for (const wear of wears) {
      const cents = price();
      rows.variants.push({
        skin_id: id, market_hash_name: `AK-47 | ${id} (${wear})`, wear_name: wear, is_stattrak: false, is_souvenir: false,
        lowest_price_cents: cents, sell_listings: 10, avg_last5_cents: cents, sample_count: 5, last_sale_at: null,
        asks: asks ? Array.from({ length: between(3, 10) }, (_, i) => cents + i * between(0, 9)).sort((a, b) => a - b) : null,
      });
    }
  };
  for (const name of ['a', 'b', 'c', 'd']) {
    rows.collections.push({ id: name, name: `The ${name} Collection`, image_url: null });
    const wears = [WEARS[between(0, 1)].name, WEARS[between(2, 4)].name];
    add(name, `${name}-in`, 'rarity_rare_weapon', 0, [1, 0.8, 0.5][between(0, 2)], wears, () => between(20, 120), random() < 0.5);
    for (let i = between(1, 2); i > 0; i--) {
      // From the cleanest wear to the most worn, prices fall.
      let price = between(400, 1600);
      add(name, `${name}-out${i}`, 'rarity_mythical_weapon', 0, [1, 0.7, 0.4][between(0, 2)], WEARS.map((wear) => wear.name), () => (price = Math.max(10, Math.round(price * (0.4 + random() * 0.5)))), false);
    }
  }
  return buildCatalog(rows);
}

// The most any contract that takes any float can make, found by trying them all.
function bestByHand(catalog: Catalog): number {
  const options = [...catalog.items.values()]
    .filter((item) => item.rarityId === 'rarity_rare_weapon')
    .flatMap((item) => item.variants.map((variant) => ({ item, variant })));
  let best = -Infinity;
  const quantities = options.map(() => 0);
  const visit = (index: number, open: number) => {
    if (index === options.length - 1) {
      quantities[index] = open;
      const lines = options.flatMap(({ item, variant }, i) =>
        quantities[i] > 0 ? [{ skinId: item.primarySkinId, wear: variant.wear, souvenir: false, quantity: quantities[i], float: null }] : []);
      const built = evaluateBuild(catalog, { statTrak: false, lines });
      const anyFloat = built.result?.outcomes.every((outcome) => outcome.possible_wears.length === 1 && outcome.listed);
      if (built.filled === 10 && built.cost_complete && anyFloat) best = Math.max(best, built.result!.ev_cents);
      return;
    }
    for (let quantity = 0; quantity <= open; quantity++) {
      quantities[index] = quantity;
      visit(index + 1, open - quantity);
    }
  };
  visit(0, 10);
  return best;
}

test('mixes: nothing beats the best one found, whatever the number of collections', () => {
  const collections = new Set<number>();
  // In these the best contract mixes one, two or three collections.
  for (const seed of [5, 10, 18, 43, 69, 77, 92]) {
    const catalog = randomCatalog(seed);
    const [found] = filterLeaderboard(buildLeaderboard(catalog, 'wear')).entries;
    const expected = bestByHand(catalog);
    assert.ok(Math.abs(found.ev_cents - expected) <= 1, `seed ${seed}: found ${found.ev_cents}, best is ${expected}`);
    collections.add(found.collections.length);
  }
  assert.deepEqual([...collections].sort(), [1, 2, 3]);
});

test('mixes: every one is a full contract that pays, with figures that add up', () => {
  for (const catalog of [randomCatalog(77), randomCatalog(92)]) {
    const mixes = buildLeaderboard(catalog).filter(isMix);
    assert.ok(mixes.length > 0);
    for (const entry of mixes) {
      assert.ok(entry.ev_cents > 0, entry.id);
      assert.equal(entry.inputs.reduce((sum, input) => sum + input.quantity, 0), entry.num_inputs);
      assert.equal(entry.inputs.reduce((sum, input) => sum + input.total_cents, 0), entry.total_cost_cents);
      assert.equal(entry.cost_checked, entry.inputs.every((input) => input.cost_checked));
      assert.ok(Math.abs(entry.outcomes.reduce((sum, outcome) => sum + outcome.probability, 0) - 1) < 1e-3);
      assert.equal(entry.collections.length, new Set(entry.inputs.map((input) => input.collection_id)).size);
    }
  }
});

test('mixes: specific floats keep their promise at both ends of every range', () => {
  const catalog = randomCatalog(168);
  const mixes = buildLeaderboard(catalog).filter((entry) => isMix(entry) && !entry.any_float);
  assert.ok(mixes.length > 0);
  for (const entry of mixes) {
    // Just inside, because a range ends where the next wear starts.
    for (const at of [0.001, 0.5, 0.999]) {
      const lines = entry.inputs.map(({ skin_id: skinId, wear_name: wear, quantity, required_float_range: [low, high] }) =>
        ({ skinId, wear, souvenir: false, quantity, float: low + at * (high - low) }));
      const built = evaluateBuild(catalog, { statTrak: false, lines });
      assert.ok(Math.abs(built.result!.ev_cents - entry.ev_cents) <= 1, `${entry.id} at ${at}: ${built.result!.ev_cents}, not ${entry.ev_cents}`);
    }
    for (const { required_float_range: needed, wear_float_range: wear } of entry.inputs) {
      assert.ok(needed[0] >= wear[0] && needed[1] <= wear[1]);
      assert.ok(needed[1] - needed[0] >= (wear[1] - wear[0]) / 2 - 1e-4, 'at least half of the wear works');
    }
  }
});

test('mixes: opening one in the builder gives the same figures', () => {
  const catalog = randomCatalog(77);
  const mixes = buildLeaderboard(catalog).filter(isMix);
  for (const anyFloat of [true, false]) assert.ok(mixes.some((entry) => entry.any_float === anyFloat));
  for (const entry of mixes) {
    const params = new URL(contractHref(entry), 'https://example.test').searchParams;
    const { statTrak, lines } = decodeBuild({ c: params.get('c'), st: params.get('st') });
    // These ids have no "skin-" prefix, which links leave out.
    const built = evaluateBuild(catalog, { statTrak, lines: lines.map((line) => ({ ...line, skinId: line.skinId.slice(5) })) });
    assert.equal(built.filled, entry.num_inputs, entry.id);
    assert.equal(built.cost_cents, entry.total_cost_cents, entry.id);
    assert.equal(built.result!.ev_cents, entry.ev_cents, entry.id);
    assert.equal(built.result!.profit_chance, entry.profit_chance, entry.id);
  }
});

test('mixes: near copies of a better contract are left out, and the filter splits the list', () => {
  const contract = (id: string, ev: number, ...parts: [string, number][]) => ({
    id, ev_cents: ev, roi_percent: -ev, profit_chance: 0.5, total_cost_cents: 100, any_float: true, num_inputs: 10,
    inputs: parts.map(([name, quantity]) => ({ market_hash_name: name, quantity })),
  }) as TradeupLeaderboardEntry;
  const entries = [
    contract('best', 90, ['a', 6], ['b', 4]),
    contract('nearly', 80, ['a', 5], ['b', 3], ['c', 2]),
    contract('single', 70, ['a', 10]),
    contract('half', 60, ['a', 5], ['c', 5]),
    contract('other', 50, ['d', 9], ['e', 1]),
  ];
  const ids = (options: Parameters<typeof filterLeaderboard>[1]) => filterLeaderboard(entries, options).entries.map((entry) => entry.id);
  assert.deepEqual(ids({}), ['best', 'single', 'half', 'other']);
  assert.deepEqual(ids({ inputs: 'single' }), ['single']);
  assert.deepEqual(ids({ inputs: 'mixed' }), ['best', 'half', 'other']);
  // Which of two look-alikes stays depends on the ranking.
  assert.deepEqual(ids({ inputs: 'mixed', sort: 'roi' }), ['other', 'half', 'best']);
  assert.equal(filterLeaderboard(entries, { limit: 1 }).total_matches, 4);
});

test('mixes: a short name says what else goes in', () => {
  const entries = buildLeaderboard(randomCatalog(77));
  const single = entries.find((entry) => !isMix(entry))!;
  assert.equal(contractName(single).rest, null);
  assert.equal(contractMakeup(single), `${single.inputs[0].is_souvenir ? 'Souvenir ' : ''}${single.inputs[0].wear_name}`);
  const mix = entries.find((entry) => entry.collections.length === 2)!;
  const others = mix.num_inputs - mix.inputs[0].quantity;
  assert.equal(contractName(mix).rest, `${others} other skin${others === 1 ? '' : 's'}`);
  assert.equal(contractMakeup(mix), 'Mix from 2 collections');
});
