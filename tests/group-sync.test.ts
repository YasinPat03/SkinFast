import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { MarketItem } from '../src/lib/market/store';
import type { ListingGroup } from '../src/lib/steam/listing-page';

// Nothing listens here, so any write fails the test.
process.env.DATABASE_URL = 'postgres://test:test@127.0.0.1:1/test';

test('group sync: the page of another item changes nothing', async () => {
  const { syncListingGroup } = await import('../src/lib/market/group-sync');
  const item: MarketItem = {
    name: 'AK-47 | Redline',
    weaponName: 'AK-47',
    patternName: 'Redline',
    skinIds: ['skin-1'],
    variants: [
      { marketHashName: 'AK-47 | Redline (Field-Tested)', isStatTrak: false, isSouvenir: false, listed: true, salesCheckedAt: null },
    ],
  };
  const other = 'AK-47 | Slate (Field-Tested)';
  const page: ListingGroup = {
    hasMarketData: true,
    groupId: 'G1',
    currencyId: 1,
    buckets: [{ marketHashName: other, minPriceMinor: 500 }],
    histories: new Map([[other, [{ time: 1_766_000_000, price: 5, count: 3 }]]]),
    orderbooks: new Map(),
  };
  const result = await syncListingGroup(item, page, { convertAllListings: true });
  assert.equal(result.status, 'no_data');
  assert.deepEqual([result.unlistedMarked, result.listingsWritten, result.salesWritten], [[], [], []]);
});
