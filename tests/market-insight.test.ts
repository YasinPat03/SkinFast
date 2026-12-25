import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { buyerPays, sellerReceives } from '../src/lib/market/fees';
import { DAILY_DAYS, compactHistory, decodeHistory, encodeHistory, marketStats, weightedMedian } from '../src/lib/market/history';
import { lotCost } from '../src/lib/market/lot';
import { parseListingGroupHtml } from '../src/lib/steam/listing-page';

// GetTotalWithFees / GetItemPriceFromTotal, transcribed from Steam's
// economy_common.js (2026-12-25) for a USD wallet.
function steamTotal(base: number): number {
  const valid = (n: number) => (n <= 1 ? 1 : n);
  return valid(base) + valid(Math.floor(base * 0.1)) + valid(Math.floor(base * 0.05));
}
function steamItemPriceFromTotal(total: number): number {
  let base = Math.max(1, Math.min(Math.floor(total / (1.0 + 0.1 + 0.05)), total - 2));
  for (let i = 0; i < 3; i++) {
    const calculated = steamTotal(base);
    if (calculated === total) return base;
    if (calculated < total) base += 1;
    else {
      base -= 1;
      break;
    }
  }
  return Math.max(1, base);
}

test('fees: match what Steam computes for every price up to $400 and samples above', () => {
  for (let price = 3; price <= 40_000; price++) assert.equal(sellerReceives(price), steamItemPriceFromTotal(price), `at ${price}`);
  for (let price = 40_001; price <= 200_000; price += 37) assert.equal(sellerReceives(price), steamItemPriceFromTotal(price), `at ${price}`);
});

test('fees: known sales, and prices too low to sell at', () => {
  assert.equal(sellerReceives(10_000), 8697);
  assert.equal(sellerReceives(3), 1);
  assert.equal(sellerReceives(2), 0);
  assert.equal(sellerReceives(Number.NaN), 0);
  assert.equal(buyerPays(100), 115);
});

test('lot cost: sums the actual copies, and trusts the newer lowest price', () => {
  assert.deepEqual(lotCost(100, null, 10), { cents: 1000, checked: false });
  assert.deepEqual(lotCost(100, [100, 120, 150], 3), { cents: 370, checked: true });
  // The two cheapest have sold since the book was read.
  assert.deepEqual(lotCost(130, [100, 120, 150], 3), { cents: 410, checked: true });
  // Someone listed a cheaper one since.
  assert.deepEqual(lotCost(90, [100, 120, 150], 3), { cents: 310, checked: true });
  assert.equal(lotCost(100, [100, 120], 3), null);
});

const DAY = 86_400;
const NOW = Date.UTC(2026, 11, 25, 12);
const daysAgo = (days: number) => NOW / 1000 - days * DAY;

test('usual price: one overpaid copy does not move it', () => {
  const sales = Array.from({ length: 14 }, (_, i) => ({ time: daysAgo(i * 0.5 + 0.1), price: 10, count: 1 }));
  sales.unshift({ time: daysAgo(0.01), price: 90, count: 1 });
  const stats = marketStats(sales, 1, NOW)!;
  assert.equal(stats.usualCents, 1000);
  assert.equal(stats.sold30d, 15);
});

test('stats: old sales only count when there is nothing recent', () => {
  const sale = (days: number, price: number) => ({ time: daysAgo(days), price, count: 1 });
  // Two recent sales outweigh a year of dearer ones.
  const slow = [sale(5, 10), sale(40, 12), ...Array.from({ length: 13 }, (_, i) => sale(70 + i * 20, 30))];
  assert.equal(marketStats(slow, 1, NOW)!.usualCents, 1100);
  // Nothing in 60 days: the median of the last five.
  const quiet = [sale(100, 20), sale(120, 22), sale(140, 21), sale(160, 80), sale(180, 19), sale(900, 1), sale(901, 1), sale(902, 1)];
  assert.equal(marketStats(quiet, 1, NOW)!.usualCents, 2100);
  assert.equal(marketStats(quiet, 1, NOW)!.sold30d, 0);
});

test('stats: change needs enough sales in both weeks, and prices convert with the rate', () => {
  const week = (start: number, price: number, count: number) => ({ time: daysAgo(start), price, count });
  assert.equal(marketStats([week(2, 12, 6), week(33, 10, 6)], 1, NOW)!.change30d, 20);
  assert.equal(marketStats([week(2, 12, 6), week(33, 10, 2)], 1, NOW)!.change30d, null);
  assert.equal(marketStats([week(2, 10, 6)], 0.7, NOW)!.usualCents, 700);
  assert.equal(marketStats([], 1, NOW), null);
});

test('median: weighs by copies sold and splits an even count', () => {
  assert.equal(weightedMedian([{ price: 1, count: 1 }, { price: 5, count: 3 }]), 5);
  assert.equal(weightedMedian([{ price: 2, count: 2 }, { price: 4, count: 2 }]), 3);
  assert.equal(weightedMedian([]), null);
});

test('history: one point a day, 30-day points further back, and it survives storage', () => {
  const sales = [
    { time: daysAgo(0.1), price: 10, count: 1 },
    { time: daysAgo(0.2), price: 12, count: 3 },
    { time: daysAgo(5), price: 9, count: 2 },
    ...Array.from({ length: 60 }, (_, i) => ({ time: daysAgo(DAILY_DAYS + 40 + i), price: 5, count: 1 })),
  ];
  const points = compactHistory(sales, 1, NOW);
  assert.deepEqual(points.at(-1)!.slice(1), [1200, 4]);
  assert.ok(points.length <= 5, `${points.length} points`);
  assert.equal(points.reduce((sum, point) => sum + point[2], 0), 66);
  assert.deepEqual(decodeHistory(encodeHistory({ 'A | B (Factory New)': points })), { 'A | B (Factory New)': points });
});

test('listing page: the embedded order book is read copy by copy', () => {
  const group = parseListingGroupHtml(readFileSync(join(__dirname, 'fixtures', 'listing-group.html'), 'utf8'));
  assert.deepEqual([...group.orderbooks.keys()], ['★ Karambit | Doppler (Factory New)']);
  const book = group.orderbooks.get('★ Karambit | Doppler (Factory New)')!;
  assert.deepEqual(book.askUnits, [207051, 211800]);
  assert.equal(book.currencyId, 20);
});
