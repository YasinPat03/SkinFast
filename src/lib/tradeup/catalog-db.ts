// Loads the trade-up catalog from Postgres and caches it across both Vercel's
// shared Next.js Data Cache (gzipped to stay well under the 2 MB entry ceiling)
// and per-process memory.
//
// Static metadata (~2.6 MB raw; skins, collections, cases, variant identities)
// changes only on the daily metadata import and is cached for 24h. Dynamic
// price/sale quotes are queried by integer variant id for priced/sold rows only
// (~1.2 MB raw, ~400 KB gzipped) and cached for 60m, keeping Supabase egress bounded regardless
// of serverless cold starts or request volume.

import { gunzipSync, gzipSync } from 'node:zlib';
import { revalidateTag, unstable_cache } from 'next/cache';
import sql from '../db';
import { whenMigrated } from '../market/insight-store';
import { SOUVENIR_PACKAGE_SQL_PATTERN } from '../souvenir';
import {
  type Catalog,
  type CatalogRows,
  type CollectionRow,
  type CollectionSkinRow,
  type CrateRow,
  type CrateSkinRow,
  type SkinRow,
  type VariantRow,
  buildCatalog,
} from './catalog';

export const CATALOG_METADATA_TAG = 'catalog-metadata';
export const CATALOG_PRICES_TAG = 'catalog-prices';

// Shared Data Cache TTLs (seconds).
const STATIC_CACHE_TTL_SEC = 24 * 60 * 60;
const QUOTES_CACHE_TTL_SEC = 60 * 60;

// Per-process memory TTL keeps warm instances from gunzipping and rebuilding
// the Catalog + WeakMap leaderboard on every request.
const CATALOG_TTL_MS = 10 * 60_000;

export interface StaticVariantRow {
  id: number;
  skin_id: string;
  market_hash_name: string;
  wear_name: string;
  is_stattrak: boolean;
  is_souvenir: boolean;
}

export interface StaticCatalogData {
  skins: SkinRow[];
  collections: CollectionRow[];
  collectionSkins: CollectionSkinRow[];
  crates: CrateRow[];
  crateSkins: CrateSkinRow[];
  variants: StaticVariantRow[];
}

// Compact positional tuple: [variant_id, lowest_price_cents, avg_last5_cents,
// last_sale_at, usual_cents, sold_30d, change_30d, asks]. The last four come from
// the insight tables and are left off when there is nothing in them.
export type PriceQuoteTuple = [
  id: number,
  listing: number | null,
  average: number | null,
  lastSale: string | null,
  usual?: number | null,
  sold30d?: number | null,
  change30d?: number | null,
  asks?: number[] | null,
];

// Order books older than this no longer describe what is for sale.
const ORDER_BOOK_MAX_AGE_HOURS = 24;

interface QuotesPayload {
  quotes: PriceQuoteTuple[];
  casePrices: Record<string, number>;
}

interface InsightRow {
  id: number;
  usual_cents: number | null;
  sold_30d: number | null;
  change_30d: number | null;
  asks: number[] | null;
}

interface QuoteRow {
  id: number;
  lowest_price_cents: number | null;
  avg_last5_cents: number | null;
  last_sale_at: string | null;
}

export function encodeGzipJson(value: unknown): string {
  return gzipSync(Buffer.from(JSON.stringify(value))).toString('base64');
}

export function decodeGzipJson<T>(encoded: string): T {
  return JSON.parse(gunzipSync(Buffer.from(encoded, 'base64')).toString('utf8')) as T;
}

export function mergeCatalogRows(
  staticData: StaticCatalogData,
  quotes: PriceQuoteTuple[],
  casePrices: Record<string, number> = {},
): CatalogRows {
  const quotesById = new Map<number, PriceQuoteTuple>();
  for (const quote of quotes) {
    quotesById.set(quote[0], quote);
  }

  const variants: VariantRow[] = staticData.variants.map((variant) => {
    const quote = quotesById.get(variant.id);
    return {
      skin_id: variant.skin_id,
      market_hash_name: variant.market_hash_name,
      wear_name: variant.wear_name,
      is_stattrak: variant.is_stattrak,
      is_souvenir: variant.is_souvenir,
      lowest_price_cents: quote ? quote[1] : null,
      sell_listings: null,
      avg_last5_cents: quote ? quote[2] : null,
      sample_count: null,
      last_sale_at: quote ? quote[3] : null,
      usual_cents: quote?.[4],
      sold_30d: quote?.[5],
      change_30d: quote?.[6],
      asks: quote?.[7],
    };
  });

  return {
    skins: staticData.skins,
    collections: staticData.collections,
    collectionSkins: staticData.collectionSkins,
    crates: staticData.crates,
    crateSkins: staticData.crateSkins,
    variants,
    casePrices,
  };
}

async function fetchStaticCatalogEncoded(): Promise<string> {
  const [skins, collections, collectionSkins, crates, crateSkins, variants] = await Promise.all([
    sql<SkinRow[]>`
      SELECT id, name, weapon_name, rarity_id, rarity_name, min_float, max_float, image_url
      FROM skins
      ORDER BY id
    `,
    sql<CollectionRow[]>`SELECT id, name, image_url FROM collections`,
    sql<CollectionSkinRow[]>`SELECT collection_id, skin_id, rarity_id FROM collection_skins ORDER BY collection_id, skin_id`,
    // Only cases with knives/gloves matter here; souvenir packages and capsules do not.
    sql<CrateRow[]>`
      SELECT id, name, image_url FROM crates
      WHERE id IN (SELECT crate_id FROM crate_skins WHERE is_rare)
    `,
    sql<CrateSkinRow[]>`
      SELECT crate_id, skin_id, is_rare FROM crate_skins
      WHERE crate_id IN (SELECT crate_id FROM crate_skins WHERE is_rare)
      ORDER BY crate_id, skin_id
    `,
    sql<StaticVariantRow[]>`
      SELECT id, skin_id, market_hash_name, wear_name, is_stattrak, is_souvenir
      FROM skin_variants
      -- Souvenirs that only exist by crafting are not inputs we recommend or price.
      WHERE NOT is_souvenir OR skin_id IN (
        SELECT cs.skin_id FROM crate_skins cs
        JOIN crates c ON c.id = cs.crate_id
        WHERE c.name LIKE ${SOUVENIR_PACKAGE_SQL_PATTERN}
      )
    `,
  ]);
  return encodeGzipJson({ skins, collections, collectionSkins, crates, crateSkins, variants } satisfies StaticCatalogData);
}

async function fetchPriceQuotesEncoded(): Promise<string> {
  const [rows, insights, cases] = await Promise.all([fetchQuoteRows(), fetchInsights(), fetchCasePrices()]);
  const insightById = new Map(insights.map((row) => [row.id, row]));
  const quotes = rows.map((row): PriceQuoteTuple => {
    const base = [row.id, row.lowest_price_cents, row.avg_last5_cents, row.last_sale_at] as const;
    const more = insightById.get(row.id);
    if (!more) return [...base];
    const stats = [...base, more.usual_cents, more.sold_30d, more.change_30d] as const;
    return more.asks ? [...stats, more.asks] : [...stats];
  });
  return encodeGzipJson({ quotes, casePrices: cases } satisfies QuotesPayload);
}

async function fetchInsights(): Promise<InsightRow[]> {
  return whenMigrated(
    async () => [...(await sql<InsightRow[]>`
      SELECT sv.id, m.usual_cents, m.sold_30d, m.change_30d, b.asks
      FROM skin_variants sv
      LEFT JOIN market_stats m ON m.market_hash_name = sv.market_hash_name
      LEFT JOIN order_books b ON b.market_hash_name = sv.market_hash_name
        AND b.updated_at > NOW() - (${ORDER_BOOK_MAX_AGE_HOURS} || ' hours')::INTERVAL
      WHERE m.market_hash_name IS NOT NULL OR b.market_hash_name IS NOT NULL
    `)],
    [],
  );
}

async function fetchCasePrices(): Promise<Record<string, number>> {
  const rows = await whenMigrated(
    async () => [...(await sql<{ name: string; cents: number }[]>`
      SELECT c.name, b.asks[1] AS cents FROM crates c JOIN order_books b ON b.market_hash_name = c.name
      WHERE b.asks[1] > 0
    `)],
    [],
  );
  return Object.fromEntries(rows.map((row) => [row.name, row.cents]));
}

async function fetchQuoteRows(): Promise<QuoteRow[]> {
  return sql<QuoteRow[]>`
    SELECT sv.id,
           CASE WHEN p.lowest_price_cents > 0 THEN p.lowest_price_cents END AS lowest_price_cents,
           CASE WHEN l.avg_last5_cents > 0 THEN l.avg_last5_cents END AS avg_last5_cents,
           CASE WHEN l.avg_last5_cents > 0 THEN LEFT(l.last_sale_at, 10) END AS last_sale_at
    FROM skin_variants sv
    LEFT JOIN prices p ON p.market_hash_name = sv.market_hash_name
    LEFT JOIN last_sold_avg l ON l.market_hash_name = sv.market_hash_name
    WHERE p.lowest_price_cents > 0 OR l.avg_last5_cents > 0
  `;
}

const getCachedStaticCatalogEncoded = unstable_cache(
  fetchStaticCatalogEncoded,
  ['tradeup-catalog-static-v2'],
  { revalidate: STATIC_CACHE_TTL_SEC, tags: [CATALOG_METADATA_TAG] },
);

const getCachedPriceQuotesEncoded = unstable_cache(
  fetchPriceQuotesEncoded,
  ['tradeup-catalog-quotes-v2'],
  { revalidate: QUOTES_CACHE_TTL_SEC, tags: [CATALOG_PRICES_TAG] },
);

async function runWithDataCache<T>(cachedFn: () => Promise<T>, fallback: () => Promise<T>): Promise<T> {
  try {
    return await cachedFn();
  } catch (error) {
    // CLI scripts and unit tests invoke code outside Next.js's request store.
    if (error instanceof Error && error.message.includes('incrementalCache missing')) {
      return fallback();
    }
    throw error;
  }
}

let cached: { catalog: Catalog; expiresAt: number } | null = null;
let inflight: Promise<Catalog> | null = null;

export async function loadCatalogRows(): Promise<CatalogRows> {
  const [staticEncoded, quotesEncoded] = await Promise.all([
    runWithDataCache(getCachedStaticCatalogEncoded, fetchStaticCatalogEncoded),
    runWithDataCache(getCachedPriceQuotesEncoded, fetchPriceQuotesEncoded),
  ]);
  const { quotes, casePrices } = decodeGzipJson<QuotesPayload>(quotesEncoded);
  return mergeCatalogRows(decodeGzipJson<StaticCatalogData>(staticEncoded), quotes, casePrices);
}

export async function getCatalog(): Promise<Catalog> {
  if (cached && cached.expiresAt > Date.now()) return cached.catalog;

  if (!inflight) {
    inflight = loadCatalogRows()
      .then((rows) => {
        const catalog = buildCatalog(rows);
        cached = { catalog, expiresAt: Date.now() + CATALOG_TTL_MS };
        return catalog;
      })
      .finally(() => {
        inflight = null;
      });
  }

  if (cached) {
    // Serve the stale copy; a failed refresh is logged and retried next call.
    inflight.catch((error) => console.error('[tradeup-catalog] refresh failed', error));
    return cached.catalog;
  }
  return inflight;
}

// Called after prices or metadata are written in this process. Price writes only
// clear this instance's RAM copy so the shared 60m Data Cache is not busted on
// every 5-minute cron tick; metadata imports also revalidate the 24h static tag.
export function invalidateCatalog(options: { metadata?: boolean } = {}): void {
  if (cached) cached.expiresAt = 0;
  if (options.metadata) {
    try {
      revalidateTag(CATALOG_METADATA_TAG, 'max');
    } catch {
      // Ignore outside Next.js request context (e.g. CLI metadata import).
    }
  }
}
