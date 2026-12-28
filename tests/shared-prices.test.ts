// The site runs on several servers. Each keeps the prices in memory and takes them
// from one shared snapshot, so what a page shows must not depend on who answers.

import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import 'next/dist/server/node-environment-baseline'; // has to come before the next line
import { type WorkStore, workAsyncStorage } from 'next/dist/server/app-render/work-async-storage.external';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Catalog } from '../src/lib/tradeup/catalog';
import { fixtureRows } from './helpers/catalog-fixture';

const SECOND = 1000;
const MINUTE = 60 * SECOND;

let catalogDb: typeof import('../src/lib/tradeup/catalog-db');
const rows = fixtureRows();

// A database that only knows the listing price of the first variant (see src/lib/db.ts).
let databaseCents = 0;
const url = 'postgres://test:test@127.0.0.1:1/test';
process.env.DATABASE_URL = url;
Object.assign(globalThis, {
  skinfastDatabase: {
    url,
    sql: async ([query]: TemplateStringsArray) =>
      query.includes('JOIN prices') ? [{ id: 1, lowest_price_cents: databaseCents, avg_last5_cents: null, last_sale_at: null }] : [],
  },
});

// Next's shared cache, reduced to what it answers when asked for prices.
let sharedPrices: () => Promise<{ readAt: number; data: string }>;
let isStale = false;
let timesAsked = 0;
let incrementalCache: WorkStore['incrementalCache'];

before(async () => {
  catalogDb = await import('../src/lib/tradeup/catalog-db');
  const variants = rows.variants.map((variant, index) => ({ ...variant, id: index + 1 }));
  const metadata = { readAt: 0, data: catalogDb.encodeGzipJson({ ...rows, variants }) };
  const get = async (key: string) => {
    if (!key.includes('tradeup-catalog-quotes')) return metadata;
    timesAsked++;
    return sharedPrices();
  };
  incrementalCache = {
    generateCacheKey: async (key: string) => key,
    get: async (key: string) => ({ isStale, value: { kind: 'FETCH', data: { body: JSON.stringify(await get(key)) } } }),
    set: async () => {},
  } as unknown as WorkStore['incrementalCache'];
  Object.assign(globalThis, { __incrementalCache: incrementalCache });
});

// The prices as read at some moment, with the first variant's set to tell snapshots apart.
function snapshot(readAt: number, firstCents: number, asks: Record<string, number[]> = {}) {
  const quotes = rows.variants.map(({ market_hash_name: name, lowest_price_cents: listing, avg_last5_cents: sale }, index) =>
    [index + 1, index === 0 ? firstCents : listing, sale, null, null, null, null, asks[name] ?? null]);
  return { readAt, data: catalogDb.encodeGzipJson({ quotes, casePrices: {} }) };
}

function firstPrice(catalog: Catalog): number | null | undefined {
  const [{ skin_id: skinId, market_hash_name: name }] = rows.variants;
  return catalog.itemBySkinId.get(skinId)?.variants.find(({ marketHashName }) => marketHashName === name)?.listingCents;
}

test('a server moves to new prices the moment the shared snapshot is due, whenever it got the old ones', async (t) => {
  const start = Date.UTC(2026, 11, 1);
  const [old, fresh] = [snapshot(start, 500), snapshot(start + 60 * MINUTE, 555)];
  t.mock.timers.enable({ apis: ['Date'], now: start + 40 * MINUTE });

  sharedPrices = async () => old;
  const first = await catalogDb.getCatalog();
  assert.equal(firstPrice(first), 500);

  timesAsked = 0;
  t.mock.timers.setTime(start + 60 * MINUTE - 1);
  assert.equal(await catalogDb.getCatalog(), first);
  assert.equal(timesAsked, 0);

  // Not the old prices once more: another server may already have shown the new ones.
  sharedPrices = async () => fresh;
  t.mock.timers.setTime(start + 60 * MINUTE);
  assert.equal(firstPrice(await catalogDb.getCatalog()), 555);
});

test('the server that replaces the snapshot shows the new prices at once, and never the old ones again', async (t) => {
  const start = Date.UTC(2026, 11, 2);
  const old = snapshot(start, 500);
  t.mock.timers.enable({ apis: ['Date'], now: start });
  sharedPrices = async () => old;
  await catalogDb.getCatalog();

  // The first visitor after an hour isn't kept waiting: Next reads the new prices afterwards.
  isStale = true;
  t.after(() => { isStale = false; });
  databaseCents = 555;
  t.mock.timers.setTime(start + 61 * MINUTE);
  const request = { incrementalCache } as WorkStore;
  assert.equal(firstPrice(await workAsyncStorage.run(request, () => catalogDb.getCatalog())), 500);
  await Promise.all(Object.values(request.pendingRevalidates ?? {}));
  assert.equal(firstPrice(await catalogDb.getCatalog()), 555);

  // Even if the shared cache still has the old ones when it is asked again.
  isStale = false;
  timesAsked = 0;
  t.mock.timers.tick(5 * SECOND);
  assert.equal(firstPrice(await catalogDb.getCatalog()), 555);
  assert.equal(timesAsked, 1);
});

test('while the snapshot is being replaced, a server asks again soon and then less and less often', async (t) => {
  const start = Date.UTC(2026, 11, 3);
  const [old, fresh] = [snapshot(start, 500), snapshot(start + 100 * MINUTE, 555)];
  t.mock.timers.enable({ apis: ['Date'], now: start });

  sharedPrices = async () => old;
  const first = await catalogDb.getCatalog();
  const askedAfter: number[] = [];
  for (let second = 0; second <= 30 * 60; second++) {
    t.mock.timers.setTime(start + 60 * MINUTE + second * SECOND);
    timesAsked = 0;
    assert.equal(await catalogDb.getCatalog(), first, 'the same prices are not built again');
    if (timesAsked > 0) askedAfter.push(second);
  }
  assert.deepEqual(askedAfter, [0, 5, 15, 35, 75, 155, 315, 635, 1235]);

  sharedPrices = async () => fresh;
  t.mock.timers.setTime(start + 101 * MINUTE);
  assert.equal(firstPrice(await catalogDb.getCatalog()), 555);
});

test('old prices stay up when new ones fail to load or take too long', async (t) => {
  const start = Date.UTC(2026, 11, 4);
  const old = snapshot(start, 500);
  const log = t.mock.method(console, 'error', () => {});
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: start });

  sharedPrices = async () => old;
  const first = await catalogDb.getCatalog();

  sharedPrices = async () => { throw new Error('the database is down'); };
  t.mock.timers.setTime(start + 60 * MINUTE);
  timesAsked = 0;
  assert.deepEqual(await Promise.all([catalogDb.getCatalog(), catalogDb.getCatalog()]), [first, first]);
  assert.equal(await catalogDb.getCatalog(), first);
  assert.equal(timesAsked, 1, 'three visitors in a row cause one attempt');
  assert.equal(log.mock.callCount(), 1);

  sharedPrices = () => new Promise(() => {});
  t.mock.timers.setTime(start + 61 * MINUTE);
  const answer = catalogDb.getCatalog();
  t.mock.timers.tick(3 * SECOND);
  assert.equal(await answer, first);
  assert.equal(log.mock.callCount(), 2);
});

test('the home page lists four trade ups whether or not one is checked, checked ones first', async (t) => {
  const start = Date.UTC(2026, 11, 5);
  const { default: MarketToday } = await import('../src/components/MarketToday');
  t.mock.timers.enable({ apis: ['Date'], now: start });
  const listed = async () => {
    const html = renderToStaticMarkup(await MarketToday());
    const list = /<h2[^>]*>Best trade ups<\/h2>.*?<\/section>/.exec(html)?.[0] ?? '';
    return [...list.matchAll(/<li>(.*?)<\/li>/g)].map(([, row]) => row.replace(/<[^>]+>/g, ' ').replace(/ +/g, ' ').trim());
  };

  sharedPrices = async () => snapshot(start, 500);
  const estimates = [
    '10× M4A4 | Narrow Battle-Scarred, about $100.00 +$73.92 on average',
    '10× M4A4 | Narrow Well-Worn, about $120.00 +$53.92 on average',
    '10× P250 | Wide Souvenir Field-Tested, about $7.00 +$11.71 on average',
    '10× P250 | Wide Field-Tested, about $10.00 +$8.71 on average',
  ];
  assert.deepEqual(await listed(), estimates);

  // This one pays less than all of those, but what it costs is certain.
  sharedPrices = async () => snapshot(start + 60 * MINUTE, 500, { 'Nova | Filler (Battle-Scarred)': Array(10).fill(8) });
  t.mock.timers.setTime(start + 60 * MINUTE);
  assert.deepEqual(await listed(), ['10× Nova | Filler Battle-Scarred, $0.80 +$0.95 on average', ...estimates.slice(0, 3)]);
});
