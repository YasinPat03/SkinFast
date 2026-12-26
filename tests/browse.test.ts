import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type ExploreFilters, casesOf, collectionsOf, exploreSkins, findCase, findCollection, tiersOf } from '../src/lib/explore';
import { slugOf } from '../src/lib/slug';
import { sellerReceives } from '../src/lib/market/fees';
import type { HistoryPoint } from '../src/lib/market/history';
import { niceTicks, toSeries } from '../src/lib/market/series';
import { KEY_CENTS, RARE_TIER, caseDrops, caseValue, chanceOf, dropValues, wearChances } from '../src/lib/tradeup/cases';
import { buildLeaderboard } from '../src/lib/tradeup/leaderboard';
import type { TradeupLeaderboardEntry } from '../src/lib/tradeup/types';
import { fixtureCatalog } from './helpers/catalog-fixture';

// The depth check imports the database client, which connects only when queried.
process.env.DATABASE_URL ??= 'postgres://test:test@127.0.0.1:1/test';

const near = (actual: number, expected: number, slack = 1e-9) =>
  assert.ok(Math.abs(actual - expected) <= slack, `${actual} is not ${expected}`);

const ALL: ExploreFilters = { query: '', weapon: '', rarity: '', wear: '', kind: 'normal', minCents: null, maxCents: null, sort: 'cheap' };

// ── Cases ───────────────────────────────────────────────────────────

test('cases: wear odds add up, and match the published bands for a full-range skin', () => {
  assert.deepEqual([...wearChances(0, 1)].map(([wear, chance]) => [wear, Math.round(chance * 1e9) / 1e9]), [
    ['Factory New', 0.03], ['Minimal Wear', 0.24], ['Field-Tested', 0.33], ['Well-Worn', 0.24], ['Battle-Scarred', 0.16],
  ]);
  for (const [min, max] of [[0, 0.08], [0.06, 0.8], [0.1, 0.7], [0.4, 0.5], [0.2, 0.2]]) {
    near([...wearChances(min, max).values()].reduce((sum, chance) => sum + chance, 0), 1);
  }
});

test('cases: wear odds agree with drawing floats at random', () => {
  // A small seeded generator, so the test never flickers.
  let seed = 42;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const bands: [number, number, number][] = [[0.03, 0, 0.07], [0.24, 0.07, 0.15], [0.33, 0.15, 0.38], [0.24, 0.38, 0.45], [0.16, 0.45, 1]];
  const [min, max] = [0.06, 0.8];
  const draws = 200_000;
  let minimalWear = 0;
  for (let i = 0; i < draws; i++) {
    let roll = random();
    const [, lo, hi] = bands.find(([share]) => (roll -= share) < 0) ?? bands[4];
    const float = min + (lo + random() * (hi - lo)) * (max - min);
    if (float >= 0.07 && float < 0.15) minimalWear++;
  }
  near(wearChances(min, max).get('Minimal Wear')!, minimalWear / draws, 0.005);
});

test('cases: chances cover every drop and value is after fees', () => {
  const catalog = fixtureCatalog((rows) => { rows.casePrices = { 'Alpha Case': 100 }; });
  const box = casesOf(catalog).find((entry) => entry.name === 'Alpha Case')!;
  const { drops, missingChance } = caseDrops(box);
  near(drops.reduce((sum, drop) => sum + drop.chance, 0) + missingChance, 1);

  // The fixture's case has a Mil-Spec, a Covert and four rare items: 625 : 5 : 2.
  near(chanceOf(box, catalog.itemBySkinId.get('a-in1')!), 625 / 632);
  near(chanceOf(box, catalog.itemBySkinId.get('k-dop-3')!), 2 / 632 / 4);
  assert.equal(chanceOf(box, catalog.itemBySkinId.get('b-in1')!), 0);

  const value = caseValue(box);
  assert.equal(value.costCents, 100 + KEY_CENTS);
  near(value.returnCents, drops.reduce((sum, drop) => sum + drop.chance * (drop.variant.saleCents == null ? 0 : sellerReceives(drop.variant.saleCents)), 0), 1e-6);
  near(value.returnShare!, value.returnCents / 349);
  near(value.tiers.reduce((sum, tier) => sum + tier.returnCents, 0), value.returnCents, 1e-6);
  near(value.tiers.find((tier) => tier.tier === RARE_TIER)!.chance, 2 / 632, 0.001);
  // Nearly every drop is the P250, worth less than the opening in each wear but
  // Factory New (480 sells for 418 after fees).
  const p250New = (625 / 632) * 0.03 * 0.9;
  near(value.profitChance!, p250New + 7 / 632, 0.002);
  assert.ok(value.medianCents <= sellerReceives(240));

  const covert = dropValues(box).get(catalog.itemBySkinId.get('a-cov')!)!;
  near(covert.averageCents, 0.9 * sellerReceives(60000) + 0.1 * sellerReceives(90000), 1e-6);
});

test('cases: no price means no verdict', () => {
  const value = caseValue(casesOf(fixtureCatalog())[0]);
  assert.equal(value.costCents, null);
  assert.equal(value.returnShare, null);
  assert.equal(value.profitChance, null);
  assert.ok(value.returnCents > 0);
});

// ── Browsing ────────────────────────────────────────────────────────

test('explore: filters combine and show the version they matched', () => {
  const catalog = fixtureCatalog();
  const names = (filters: Partial<ExploreFilters>) => exploreSkins(catalog, { ...ALL, ...filters }).map((row) => row.item.name);

  assert.deepEqual(names({ weapon: 'Knives' }).sort(), ['★ Karambit', '★ Karambit | Doppler', '★ Karambit | Fade']);
  assert.deepEqual(names({ weapon: 'Gloves' }).length, 2);
  assert.deepEqual(names({ weapon: 'SMGs' }), ['MP7 | Half']);
  assert.deepEqual(names({ kind: 'souvenir' }), ['P250 | Wide']);
  assert.deepEqual(names({ query: 'ak full' }), ['AK-47 | Full']);

  const [row] = exploreSkins(catalog, { ...ALL, query: 'ak full', wear: 'Minimal Wear' });
  assert.equal(row.variant.marketHashName, 'AK-47 | Full (Minimal Wear)');
  const priced = exploreSkins(catalog, { ...ALL, minCents: 2400, maxCents: 3100 });
  assert.ok(priced.length > 0 && priced.every(({ variant }) => variant.listingCents! >= 2400 && variant.listingCents! <= 3100));
});

test('explore: bargains and movers leave out what barely trades', () => {
  const catalog = fixtureCatalog((rows) => {
    const set = (name: string, listing: number, usual: number, sold: number, change: number) =>
      Object.assign(rows.variants.find((row) => row.market_hash_name === name)!, { lowest_price_cents: listing, usual_cents: usual, sold_30d: sold, change_30d: change });
    set('AK-47 | Full (Field-Tested)', 2400, 3000, 50, 12);
    set('AWP | Red (Field-Tested)', 30000, 60000, 2, 80); // half price, but two sales a month
    set('Nova | Dust (Field-Tested)', 1, 5, 900, 200); // pennies
    set('Glock-18 | One (Field-Tested)', 290, 300, 40, -9);
  });
  const names = (sort: ExploreFilters['sort']) => exploreSkins(catalog, { ...ALL, sort }).map((row) => row.item.name);
  assert.deepEqual(names('discount'), ['AK-47 | Full', 'Glock-18 | One']);
  assert.deepEqual(names('rising'), ['AK-47 | Full']);
  assert.deepEqual(names('falling'), ['Glock-18 | One']);
  assert.equal(names('popular')[0], 'Nova | Dust');
  assert.equal(names('popular').length, exploreSkins(catalog, { ...ALL, sort: 'popular' }).length);
});

test('collections and cases are found by their address', () => {
  const catalog = fixtureCatalog();
  assert.equal(slugOf('The Dreams & Nightmares Collection'), 'the-dreams-and-nightmares-collection');
  assert.equal(slugOf('CS:GO Weapon Case 2'), 'cs-go-weapon-case-2');
  for (const pool of collectionsOf(catalog)) assert.equal(findCollection(catalog, slugOf(pool.name)), pool);
  for (const box of casesOf(catalog)) assert.equal(findCase(catalog, slugOf(box.name)), box);
  assert.equal(findCollection(catalog, 'nope'), null);
  assert.deepEqual(tiersOf(findCollection(catalog, 'the-alpha-collection')!.tiers).map((tier) => tier.name), ['Covert', 'Classified', 'Restricted', 'Mil-Spec Grade', 'Consumer Grade']);
});

// ── Depth check ─────────────────────────────────────────────────────

test('depth check: reads the best contracts first and skips losing ones', async () => {
  const { depthCandidates } = await import('../src/lib/market/depth');
  const entry = (name: string, ev: number, roi: number, any = true) => ({
    ev_cents: ev, roi_percent: roi, profit_chance: 0.5, total_cost_cents: 100, any_float: any, num_inputs: 10, inputs: name.split('+').map((part) => ({ market_hash_name: part, quantity: 5 })),
  }) as TradeupLeaderboardEntry;
  // Sorted by expected value, as the leaderboard hands them over.
  const names = depthCandidates([entry('float', 900, 1, false), entry('big', 500, 2), entry('small', 10, 90), entry('loss', -5, -5)]);
  assert.deepEqual(new Set(names.slice(0, 3)), new Set(['float', 'big', 'small']));
  assert.ok(!names.includes('loss'));
  assert.equal(names.length, 3);
  // A mix is only checked once every skin in it is.
  assert.deepEqual(depthCandidates([entry('one+two+three', 100, 1)]), ['one', 'two', 'three']);
  assert.ok(Array.isArray(depthCandidates(buildLeaderboard(fixtureCatalog()))));
});

// ── Chart series ────────────────────────────────────────────────────

test('chart: buckets keep every sale in range and take the median price', () => {
  const today = 20_000;
  const points: HistoryPoint[] = [[19_000, 500, 3], [today - 13, 100, 1], [today - 8, 900, 1], [today - 7, 110, 10], [today - 1, 130, 2], [today, 120, 5]];
  assert.deepEqual(toSeries(points, '1m', today).map((point) => point.cents), [100, 900, 110, 130, 120]);

  const weekly = toSeries(points, '1y', today);
  assert.deepEqual(weekly.map(({ day, cents, sold }) => [day, cents, sold]), [[today - 13, 110, 12], [today - 6, 120, 7]]);
  assert.equal(toSeries(points, 'all', today).reduce((sum, point) => sum + point.sold, 0), 22);
  assert.deepEqual(toSeries([], 'all', today), []);
});

test('chart: axis ticks are round and cover the data', () => {
  for (const [min, max] of [[29, 65], [3, 3], [1, 2], [8910, 14281], [12345, 9876543]]) {
    const ticks = niceTicks(min, max);
    assert.ok(ticks[0] <= min && ticks.at(-1)! >= max, `${min}-${max}: ${ticks}`);
    assert.ok(ticks.length >= 2 && ticks.length <= 7, `${min}-${max}: ${ticks}`);
    assert.ok(ticks.every((tick) => Number.isInteger(tick)));
  }
});
