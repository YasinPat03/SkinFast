import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NextRequest } from 'next/server';
import nextConfig from '../next.config';
import robots from '../src/app/robots';
import { buildCatalog } from '../src/lib/tradeup/catalog';
import { describeEligibility } from '../src/lib/tradeup/eligibility';
import { buildLeaderboard } from '../src/lib/tradeup/leaderboard';
import { fixtureRows } from './helpers/catalog-fixture';

const NEXT_DATA_CACHE_LIMIT_BYTES = 2 * 1024 * 1024;

// postgres.js connects lazily; these tests never open a real connection.
process.env.DATABASE_URL ??= 'postgres://test:test@127.0.0.1:1/test';

test('mergeCatalogRows reproduces exact Catalog, leaderboard, and eligibility output', async () => {
  const { decodeGzipJson, encodeGzipJson, mergeCatalogRows } = await import('../src/lib/tradeup/catalog-db');

  const full = fixtureRows();
  const staticData = {
    skins: full.skins,
    collections: full.collections,
    collectionSkins: full.collectionSkins,
    crates: full.crates,
    crateSkins: full.crateSkins,
    variants: full.variants.map((variant, index) => ({
      id: index + 1,
      skin_id: variant.skin_id,
      market_hash_name: variant.market_hash_name,
      wear_name: variant.wear_name,
      is_stattrak: variant.is_stattrak,
      is_souvenir: variant.is_souvenir,
    })),
  };

  // Only variants with a positive listing price or sale price appear in quotes.
  const quotes = full.variants
    .map((variant, index) => {
      const listing = variant.lowest_price_cents != null && variant.lowest_price_cents > 0 ? variant.lowest_price_cents : null;
      const sale = variant.avg_last5_cents != null && variant.avg_last5_cents > 0 ? variant.avg_last5_cents : null;
      if (listing == null && sale == null) return null;
      const day = sale != null && variant.last_sale_at ? variant.last_sale_at.slice(0, 10) : null;
      return [index + 1, listing, sale, day] as [number, number | null, number | null, string | null];
    })
    .filter((entry): entry is [number, number | null, number | null, string | null] => entry !== null);

  const staticRoundTrip = decodeGzipJson<typeof staticData>(encodeGzipJson(staticData));
  const quotesRoundTrip = decodeGzipJson<typeof quotes>(encodeGzipJson(quotes));

  const merged = mergeCatalogRows(staticRoundTrip, quotesRoundTrip);
  const fullCatalog = buildCatalog(full);
  const mergedCatalog = buildCatalog(merged);

  assert.deepEqual(buildLeaderboard(mergedCatalog), buildLeaderboard(fullCatalog));
  for (const skin of full.skins) {
    assert.deepEqual(describeEligibility(mergedCatalog, skin.id), describeEligibility(fullCatalog, skin.id));
  }
});

test('gzip-encoded static metadata and dynamic quotes stay well below Next.js 2 MB Data Cache limit at full CS2 scale', async () => {
  const { encodeGzipJson } = await import('../src/lib/tradeup/catalog-db');

  const wears = ['Factory New', 'Minimal Wear', 'Field-Tested', 'Well-Worn', 'Battle-Scarred'];
  const skins = Array.from({ length: 2126 }, (_, i) => ({
    id: `skin-${10000 + i}`,
    name: `AK-47 | Synthetic Finish ${i}`,
    weapon_name: 'AK-47',
    rarity_id: 'rarity_mythical_weapon',
    rarity_name: 'Restricted',
    min_float: 0.0,
    max_float: 0.85,
    image_url: `https://raw.githubusercontent.com/ByMykel/counter-strike-image-tracker/main/static/panorama/images/econ/default_generated/weapon_ak47_cu_finish_${i}_light_png.png`,
  }));

  const variants = skins.flatMap((skin, si) =>
    wears.flatMap((wear, wi) => [
      {
        id: si * 10 + wi * 2 + 1,
        skin_id: skin.id,
        market_hash_name: `${skin.name} (${wear})`,
        wear_name: wear,
        is_stattrak: false,
        is_souvenir: false,
      },
      {
        id: si * 10 + wi * 2 + 2,
        skin_id: skin.id,
        market_hash_name: `StatTrak™ ${skin.name} (${wear})`,
        wear_name: wear,
        is_stattrak: true,
        is_souvenir: false,
      },
    ]),
  );

  const staticPayload = {
    skins,
    collections: Array.from({ length: 70 }, (_, i) => ({
      id: `collection-set-${i}`,
      name: `The Collection ${i}`,
      image_url: `https://raw.githubusercontent.com/ByMykel/counter-strike-image-tracker/main/static/panorama/images/econ/set_icons/set_${i}_png.png`,
    })),
    collectionSkins: skins.slice(0, 1800).map((skin, i) => ({
      collection_id: `collection-set-${i % 70}`,
      skin_id: skin.id,
      rarity_id: skin.rarity_id,
    })),
    crates: Array.from({ length: 50 }, (_, i) => ({
      id: `crate-${i}`,
      name: `Weapon Case ${i}`,
      image_url: `https://raw.githubusercontent.com/ByMykel/counter-strike-image-tracker/main/static/panorama/images/econ/weapon_cases/crate_${i}_png.png`,
    })),
    crateSkins: Array.from({ length: 3500 }, (_, i) => ({
      crate_id: `crate-${i % 50}`,
      skin_id: skins[i % skins.length].id,
      is_rare: i % 5 === 0,
    })),
    variants,
  };

  const quotesPayload = variants.slice(0, 16000).map((variant, i) => [
    variant.id,
    100 + ((i * 37) % 50000),
    95 + ((i * 41) % 50000),
    `2026-12-${String((i % 28) + 1).padStart(2, '0')}`,
    97 + ((i * 43) % 50000),
    (i * 7) % 3000,
    ((i * 13) % 400) / 10 - 20,
    // One order book per skin, plus those of the best contracts.
    ...(i % 7 === 0 ? [Array.from({ length: 10 }, (_, copy) => 100 + ((i * 37) % 50000) + copy * ((i % 9) + 1))] : []),
  ]);

  const staticRawBytes = Buffer.byteLength(JSON.stringify(staticPayload));
  const staticEncodedBytes = Buffer.byteLength(JSON.stringify(encodeGzipJson(staticPayload)));
  const quotesEncodedBytes = Buffer.byteLength(JSON.stringify(encodeGzipJson(quotesPayload)));

  // Confirm raw payload exceeds 2 MB (proving why naive unstable_cache would silently fail)
  // while gzipped+base64 payloads sit comfortably under the 2 MB ceiling.
  assert.ok(staticRawBytes > NEXT_DATA_CACHE_LIMIT_BYTES, `expected raw static payload > 2 MB, got ${staticRawBytes}`);
  assert.ok(
    staticEncodedBytes < NEXT_DATA_CACHE_LIMIT_BYTES / 2,
    `expected encoded static payload < 1 MB, got ${staticEncodedBytes}`,
  );
  assert.ok(
    quotesEncodedBytes < NEXT_DATA_CACHE_LIMIT_BYTES / 4,
    `expected encoded quotes payload < 512 KB, got ${quotesEncodedBytes}`,
  );
});

test('invalidateCatalog is safe outside Next.js request context', async () => {
  const { invalidateCatalog } = await import('../src/lib/tradeup/catalog-db');
  assert.doesNotThrow(() => invalidateCatalog());
  assert.doesNotThrow(() => invalidateCatalog({ metadata: true }));
});

test('robots disallows /api/ while allowing site pages', () => {
  const config = robots();
  const rules = Array.isArray(config.rules) ? config.rules[0] : config.rules;
  assert.equal(rules.allow, '/');
  assert.equal(rules.disallow, '/api/');
});

test('next.config.ts sets 24h CDN Cache-Control header on /sitemap.xml', async () => {
  assert.equal(typeof nextConfig.headers, 'function');
  const rules = await nextConfig.headers!();
  const sitemapRule = rules.find((rule) => rule.source === '/sitemap.xml');
  assert.ok(sitemapRule, 'expected /sitemap.xml header rule');
  const cacheControl = sitemapRule.headers.find((h) => h.key.toLowerCase() === 'cache-control');
  assert.equal(cacheControl?.value, 'public, s-maxage=86400, stale-while-revalidate=86400');
});

test('/api/search sets CDN Cache-Control headers on successful responses', async (t) => {
  const { default: sql } = await import('../src/lib/db');
  const { GET } = await import('../src/app/api/search/route');
  t.mock.method(sql, 'unsafe', async () => [
    {
      id: 'skin-1',
      name: 'AK-47 | Redline',
      weapon_name: 'AK-47',
      pattern_name: 'Redline',
      rarity_id: 'rarity_legendary_weapon',
      rarity_name: 'Classified',
      image_url: null,
    },
  ]);

  const response = await GET(new NextRequest('http://localhost/api/search?q=redline'));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'public, s-maxage=300, stale-while-revalidate=600');
});
