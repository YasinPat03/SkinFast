import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { deriveUsdRate } from '../src/lib/market/fx';
import { isListingStale } from '../src/lib/market/freshness';
import {
  SteamFormatError,
  SteamHttpError,
  encodeMarketName,
  parseRetryAfterMs,
  resolveSteamRequestUrl,
} from '../src/lib/steam/http';
import { isGroupId, listingGroupUrl, parseListingGroupHtml } from '../src/lib/steam/listing-page';
import { orderbookUrl, parseOrderbookResponse } from '../src/lib/steam/orderbook';
import { summarizeRecentSales } from '../src/lib/steam/sales';
import {
  TRACKED_TYPE_TAGS,
  buildSearchQuery,
  parseSearchResponse,
  parseUsdPriceCents,
  searchUrl,
} from '../src/lib/steam/search';

// A real Steam listing-group page (★ Karambit | Doppler, fetched 2026-11-10
// from Canada, so prices are in CAD), trimmed to the parts the parser reads.
const groupHtml = readFileSync(join(__dirname, 'fixtures', 'listing-group.html'), 'utf8');

test('search: parses /market/actions grouped results with group ids and skips zero-priced entries', () => {
  const page = parseSearchResponse({
    data: {
      start: 0,
      total_count: 1958,
      grouping: 1,
      results: [
        {
          strHash: 'AK-47 | Redline (Battle-Scarred)',
          cSellOrders: 1636,
          eCurrency: 1,
          strMinSellSubtotal: '$21.64',
          asset_description: {
            market_bucket_group_name: 'AK-47 | Redline',
            market_bucket_group_id: 'G1807209A023004',
          },
        },
        {
          strHash: '★ Stiletto Knife',
          cSellOrders: 64,
          eCurrency: 1,
          strMinSellSubtotal: '$1,234.56 USD',
          asset_description: {
            market_bucket_group_name: '★ Stiletto Knife',
            market_bucket_group_id: 'G188A043003',
          },
        },
        {
          strHash: 'AK-47 | Sold Out (Factory New)',
          cSellOrders: 0,
          eCurrency: 1,
          strMinSellSubtotal: '$0.00',
          asset_description: {
            market_bucket_group_name: 'AK-47 | Sold Out',
          },
        },
      ],
    },
  });
  assert.equal(page.totalCount, 1958);
  assert.equal(page.resultCount, 3);
  assert.equal(page.grouping, 1);
  assert.deepEqual(page.groups, [
    {
      groupName: 'AK-47 | Redline',
      groupId: 'G1807209A023004',
      sampleHashName: 'AK-47 | Redline (Battle-Scarred)',
      minPriceCents: 2164,
      sellOrders: 1636,
    },
    {
      groupName: '★ Stiletto Knife',
      groupId: 'G188A043003',
      sampleHashName: '★ Stiletto Knife',
      minPriceCents: 123456,
      sellOrders: 64,
    },
  ]);
});

test('search: malformed or non-USD responses raise SteamFormatError', () => {
  assert.throws(() => parseSearchResponse(null), SteamFormatError);
  assert.throws(() => parseSearchResponse({ data: { total_count: 5 } }), SteamFormatError);
  assert.throws(
    () => parseSearchResponse({ data: { total_count: 1, results: [{ strHash: 'AK-47 | Redline' }] } }),
    SteamFormatError,
  );
  assert.throws(
    () =>
      parseSearchResponse({
        data: {
          total_count: 1,
          results: [{ strHash: 'AK-47 | Redline (Field-Tested)', eCurrency: 20, strMinSellSubtotal: 'CDN$ 46.00' }],
        },
      }),
    SteamFormatError,
  );
  assert.throws(() => parseUsdPriceCents('CDN$ 46.00'), /not in USD/);
  assert.equal(parseUsdPriceCents('$0.03'), 3);
  assert.deepEqual(parseSearchResponse({ data: { start: 0, total_count: 0, grouping: 1, results: [] } }).groups, []);
});

test('search: queries drop characters Steam ignores and URLs target /market/actions with Type facets', () => {
  assert.equal(buildSearchQuery('AK-47', 'Redline'), 'AK-47 Redline');
  assert.equal(buildSearchQuery('★ Karambit', 'Doppler'), 'Karambit Doppler');
  assert.equal(buildSearchQuery('Stiletto Knife', ''), 'Stiletto Knife');
  assert.equal(buildSearchQuery('M4A1-S', "Chantico's Fire"), "M4A1-S Chantico's Fire");

  const url = new URL(searchUrl({ start: 100, count: 100, query: 'AK-47 Redline', typeTags: TRACKED_TYPE_TAGS }));
  assert.equal(url.pathname, '/market/actions');
  assert.equal(url.searchParams.get('q'), 'Search');
  const [payload] = JSON.parse(url.searchParams.get('qp')!);
  assert.equal(payload.appid, 730);
  assert.equal(payload.start, 100);
  assert.equal(payload.count, 100);
  assert.equal(payload.strQuery, 'AK-47 Redline');
  assert.deepEqual(payload.filters.Type, [...TRACKED_TYPE_TAGS]);

  const [noQueryPayload] = JSON.parse(new URL(searchUrl({ start: 0 })).searchParams.get('qp')!);
  assert.equal('strQuery' in noQueryPayload, false);
});

test('http helpers: Retry-After parsing, relay URL resolution, and 4xx non-retryability', () => {
  assert.equal(parseRetryAfterMs('120'), 120_000);
  assert.equal(parseRetryAfterMs(null), null);
  assert.equal(parseRetryAfterMs('0'), null);
  const baseNow = Date.parse('2026-12-03T18:00:00Z');
  assert.equal(parseRetryAfterMs('Thu, 03 Dec 2026 18:05:00 GMT', baseNow), 300_000);
  assert.equal(parseRetryAfterMs('Thu, 03 Dec 2026 17:55:00 GMT', baseNow), null);

  assert.equal(
    resolveSteamRequestUrl('https://steamcommunity.com/market/actions?q=Search', undefined),
    'https://steamcommunity.com/market/actions?q=Search',
  );
  assert.equal(
    resolveSteamRequestUrl('https://steamcommunity.com/market/actions?q=Search', 'https://relay.example.com/'),
    'https://relay.example.com/market/actions?q=Search',
  );

  assert.equal(new SteamHttpError('404', 404).retryable, false);
  assert.equal(new SteamHttpError('400', 400).retryable, false);
  assert.equal(new SteamHttpError('500', 500).retryable, true);
  assert.equal(new SteamHttpError('network', null).retryable, true);
});

test('market names are fully percent-encoded, while group ids pass through directly', () => {
  assert.equal(encodeMarketName('AK-47 | Redline (Field-Tested)'), 'AK-47%20%7C%20Redline%20%28Field-Tested%29');
  assert.equal(encodeMarketName('★ StatTrak™ M9 Bayonet | Doppler (Factory New)').includes('('), false);
  assert.equal(encodeMarketName("M4A1-S | Chantico's Fire (Minimal Wear)").includes("'"), false);

  assert.equal(isGroupId('G1807209A023004'), true);
  assert.equal(isGroupId('AK-47 | Redline (Field-Tested)'), false);
  assert.equal(
    listingGroupUrl('G1807209A023004'),
    'https://steamcommunity.com/market/listings/730/G1807209A023004',
  );
  assert.equal(
    listingGroupUrl('AK-47 | Redline (Field-Tested)'),
    'https://steamcommunity.com/market/listings/730/AK-47%20%7C%20Redline%20%28Field-Tested%29',
  );
});

test('orderbook: builds queryAction URL and parses response', () => {
  const url = new URL(orderbookUrl('AK-47 | Redline (Field-Tested)'));
  assert.equal(url.pathname, '/market/orderbook');
  assert.equal(url.searchParams.get('q'), 'Load');
  assert.deepEqual(JSON.parse(url.searchParams.get('qp')!), [730, 'AK-47 | Redline (Field-Tested)']);

  assert.deepEqual(
    parseOrderbookResponse({
      data: {
        success: true,
        data: { amtMinSellOrder: 2592, amtMaxBuyOrder: 2572, cSellOrders: 1192, cBuyOrders: 47389, eCurrency: 1, rgCompactSellOrders: [2592, 3, 2600, 1, 2610, 400] },
      },
    }),
    {
      currencyId: 1,
      minSellMinor: 2592,
      maxBuyMinor: 2572,
      sellOrders: 1192,
      buyOrders: 47389,
      askUnits: [2592, 2592, 2592, 2600, 2610, 2610, 2610, 2610, 2610, 2610],
    },
  );
  assert.throws(() => parseOrderbookResponse({ data: { success: false } }), SteamFormatError);
});

test('listing page: reads every variant, its lowest listing and its sale history', () => {
  const group = parseListingGroupHtml(groupHtml);
  assert.equal(group.hasMarketData, true);
  assert.equal(group.currencyId, 20); // CAD
  assert.deepEqual(group.buckets, [
    { marketHashName: '★ Karambit | Doppler (Factory New)', minPriceMinor: 207051 },
    { marketHashName: '★ Karambit | Doppler (Minimal Wear)', minPriceMinor: 0 },
    { marketHashName: '★ StatTrak™ Karambit | Doppler (Factory New)', minPriceMinor: 254158 },
    { marketHashName: '★ StatTrak™ Karambit | Doppler (Minimal Wear)', minPriceMinor: 0 },
  ]);
  assert.equal(group.histories.size, 4);

  const history = group.histories.get('★ Karambit | Doppler (Factory New)')!;
  assert.equal(history.length, 8);
  for (const sale of history) {
    assert.ok(sale.price > 0 && sale.count > 0 && sale.time > 1_700_000_000);
  }

  // An unlisted variant still carries its sale history on the group page.
  const recent = summarizeRecentSales(group.histories.get('★ Karambit | Doppler (Minimal Wear)')!);
  assert.ok(recent);
  assert.equal(recent.sampleCount, 5);
  assert.ok(recent.averagePrice > 1000 && recent.averagePrice < 5000);
  assert.equal(recent.lastSaleAt, '2026-11-04T13:00:00.000Z');
});

test('listing page: a layout the parser does not know is an error, not "no sales"', () => {
  assert.throws(() => parseListingGroupHtml('<html><body>Market Item</body></html>'), SteamFormatError);
  assert.throws(
    () => parseListingGroupHtml('<script type="application/json" id="valve-ssr-data">{not json</script>'),
    SteamFormatError,
  );
  assert.throws(
    () => parseListingGroupHtml('<script type="application/json" id="valve-ssr-data">{"loaderData":[]}</script>'),
    /queryData is missing/,
  );
  // A sale history in an unexpected shape is rejected rather than read as empty.
  const broken = groupHtml.replace(/price_median/g, 'median_price');
  assert.throws(() => parseListingGroupHtml(broken), /unexpected shape/);
});

test('listing page: a page with no market data says so (what Steam serves for an unlisted variant)', () => {
  const empty = `<script type="application/json" id="valve-ssr-data">${JSON.stringify({
    loaderData: ['{"steamid":"0"}', 'null'],
    renderContext: { queryData: JSON.stringify({ queries: [{ queryKey: ['CookiePreferences'], state: { data: {} } }] }) },
  })}</script>`;
  const group = parseListingGroupHtml(empty);
  assert.equal(group.hasMarketData, false);
  assert.equal(group.currencyId, null);
  assert.equal(group.buckets.length, 0);
});

test('listing page: the layout Steam used until late 2026 still parses', () => {
  const queryData = JSON.stringify({
    queries: [
      {
        queryKey: ['market', 'pricehistory', 730, 'AK-47 | Redline (Field-Tested)'],
        state: { data: { ecurrency: 1, prices: [{ time: 1794315600, price_median: 31.5, purchases: 7 }] } },
      },
    ],
  });
  const renderContext = JSON.stringify({ queryData });
  const html = `<script>window.SSR.renderContext = JSON.parse(${JSON.stringify(renderContext)});</script>`;
  const group = parseListingGroupHtml(html);
  assert.equal(group.currencyId, 1);
  assert.deepEqual(group.histories.get('AK-47 | Redline (Field-Tested)'), [{ time: 1794315600, price: 31.5, count: 7 }]);
});

test('recent sales: the last 5 individual sales, newest first, weighted by purchases', () => {
  const history = [
    { time: 100, price: 10, count: 50 },
    { time: 200, price: 20, count: 2 },
    { time: 300, price: 30, count: 1 },
    { time: 400, price: 40, count: 1 },
  ];
  // 1 x 40 + 1 x 30 + 2 x 20 + 1 x 10 = 120 over 5 sales.
  assert.deepEqual(summarizeRecentSales(history), {
    averagePrice: 24,
    sampleCount: 5,
    lastSaleAt: new Date(400_000).toISOString(),
  });
  assert.equal(summarizeRecentSales([...history].reverse())!.averagePrice, 24);
  assert.deepEqual(summarizeRecentSales([{ time: 300, price: 30, count: 2 }]), {
    averagePrice: 30,
    sampleCount: 2,
    lastSaleAt: new Date(300_000).toISOString(),
  });
  assert.equal(summarizeRecentSales([]), null);
  assert.equal(summarizeRecentSales([{ time: 1, price: 0, count: 3 }]), null);
});

test('currency: the rate is the tight cluster of ratios, and scattered ratios give none', () => {
  const unchanged = [
    { usdCents: 28750, localMinor: 40595 },
    { usdCents: 35037, localMinor: 49474 },
    { usdCents: 16118, localMinor: 22760 },
    { usdCents: 29000, localMinor: 40949 },
    { usdCents: 19360, localMinor: 27337 },
  ];
  const moved = [
    { usdCents: 8599, localMinor: 12651 },
    { usdCents: 12670, localMinor: 17797 },
    { usdCents: 22465, localMinor: 32501 },
    { usdCents: 14134, localMinor: 20474 },
  ];
  const rate = deriveUsdRate([...moved, ...unchanged]);
  assert.ok(rate != null && Math.abs(rate - 0.7082) < 0.0002, `rate ${rate}`);

  assert.equal(deriveUsdRate(moved), null);
  assert.equal(deriveUsdRate([unchanged[0]]), null);
  assert.equal(deriveUsdRate([]), null);
  assert.ok(deriveUsdRate(unchanged.slice(0, 2)) != null);
  assert.equal(deriveUsdRate([...unchanged.slice(0, 2), ...moved]), null);
  assert.equal(
    deriveUsdRate([
      { usdCents: 708, localMinor: 1000 },
      { usdCents: 1062, localMinor: 1500 },
      { usdCents: 1275, localMinor: 1800 },
    ]),
    null,
  );
});

test('a listed price goes stale after 6 hours, a recorded "no listing" after 24', () => {
  const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000);
  assert.equal(isListingStale(null, null), true);
  assert.equal(isListingStale(hoursAgo(5), 1200), false);
  assert.equal(isListingStale(hoursAgo(7), 1200), true);
  assert.equal(isListingStale(hoursAgo(7), null), false);
  assert.equal(isListingStale(hoursAgo(25), null), true);
});
