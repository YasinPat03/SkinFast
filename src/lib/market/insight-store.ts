// Reads and writes of the market insight tables: `market_stats`, `price_history`
// and `order_books`. They add to the core price data and are never required: on a
// database where src/lib/schema.sql has not been applied since they were added,
// reads come back empty, writes are skipped, and the rest of the site works.

import sql from '../db';
import { type MarketStats, type SkinHistory, decodeHistory, encodeHistory } from './history';

const UNDEFINED_TABLE = '42P01';
let warned = false;

export async function whenMigrated<T>(query: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await query();
  } catch (error) {
    if ((error as { code?: string })?.code !== UNDEFINED_TABLE) throw error;
    if (!warned) console.warn('[market] insight tables are missing; run `npx tsx scripts/apply-schema.ts`');
    warned = true;
    return fallback;
  }
}

// ── Stats and history ───────────────────────────────────────────────

export async function saveStats(stats: Map<string, MarketStats>): Promise<void> {
  const rows = [...stats].map(([market_hash_name, entry]) => ({
    market_hash_name,
    usual_cents: entry.usualCents,
    sold_30d: entry.sold30d,
    change_30d: entry.change30d,
  }));
  if (rows.length === 0) return;
  await whenMigrated(async () => {
    await sql`
      INSERT INTO market_stats ${sql(rows, 'market_hash_name', 'usual_cents', 'sold_30d', 'change_30d')}
      ON CONFLICT (market_hash_name) DO UPDATE SET
        usual_cents = EXCLUDED.usual_cents, sold_30d = EXCLUDED.sold_30d,
        change_30d = EXCLUDED.change_30d, updated_at = NOW()
    `;
  }, undefined);
}

export interface VariantStats {
  market_hash_name: string;
  usual_cents: number;
  sold_30d: number;
  change_30d: number | null;
}

export async function loadStats(names: string[]): Promise<Map<string, VariantStats>> {
  if (names.length === 0) return new Map();
  const rows = await whenMigrated(
    async () => [...(await sql<VariantStats[]>`
      SELECT market_hash_name, usual_cents, sold_30d, change_30d FROM market_stats
      WHERE market_hash_name = ANY(${names})
    `)],
    [],
  );
  return new Map(rows.map((row) => [row.market_hash_name, row]));
}

// A skin is synced about twice a day, but its history only gains one point.
export async function saveHistory(skinName: string, history: SkinHistory): Promise<void> {
  if (Object.keys(history).length === 0) return;
  await whenMigrated(async () => {
    await sql`
      INSERT INTO price_history (skin_name, data) VALUES (${skinName}, ${encodeHistory(history)})
      ON CONFLICT (skin_name) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()
      WHERE price_history.updated_at < NOW() - INTERVAL '20 hours'
    `;
  }, undefined);
}

export async function loadHistory(skinId: string): Promise<{ history: SkinHistory; updatedAt: Date } | null> {
  const rows = await whenMigrated(
    async () => [...(await sql<{ data: string; updated_at: Date }[]>`
      SELECT h.data, h.updated_at FROM price_history h JOIN skins s ON s.name = h.skin_name WHERE s.id = ${skinId}
    `)],
    [],
  );
  return rows[0] ? { history: decodeHistory(rows[0].data), updatedAt: rows[0].updated_at } : null;
}

// ── Order books ─────────────────────────────────────────────────────

export interface OrderBookQuote {
  marketHashName: string;
  // One price per copy, cheapest first, USD cents.
  asks: number[];
  listings: number;
}

export async function saveOrderBooks(books: OrderBookQuote[]): Promise<void> {
  if (books.length === 0) return;
  await whenMigrated(async () => {
    for (const book of books) {
      await sql`
        INSERT INTO order_books (market_hash_name, asks, listings)
        VALUES (${book.marketHashName}, ${book.asks}::int[], ${book.listings})
        ON CONFLICT (market_hash_name) DO UPDATE SET
          asks = EXCLUDED.asks, listings = EXCLUDED.listings, updated_at = NOW()
      `;
    }
  }, undefined);
}

// Which of these were read within the last `hours`.
export async function freshOrderBooks(names: string[], hours: number): Promise<Set<string> | null> {
  if (names.length === 0) return new Set();
  const rows = await whenMigrated(
    async () => [...(await sql<{ market_hash_name: string }[]>`
      SELECT market_hash_name FROM order_books
      WHERE market_hash_name = ANY(${names}) AND updated_at > NOW() - (${hours} || ' hours')::INTERVAL
    `)],
    null,
  );
  return rows && new Set(rows.map((row) => row.market_hash_name));
}
