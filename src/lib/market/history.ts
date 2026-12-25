// Turns the sale history on Steam's listing page into the three things the site
// uses: a compact price history to chart, what a copy usually sells for, and how
// often one sells. The page is downloaded for its prices anyway, so none of this
// costs an extra request.

import { gunzipSync, gzipSync } from 'node:zlib';
import type { SaleBucket } from '../steam/listing-page';

const DAY = 86_400;

// Days kept one by one; older sales are merged into 30-day points.
export const DAILY_DAYS = 400;
const OLD_BUCKET_DAYS = 30;

// [day since 1970, price in USD cents, copies sold]
export type HistoryPoint = [day: number, cents: number, sold: number];
export type SkinHistory = Record<string, HistoryPoint[]>;

// ── Medians ─────────────────────────────────────────────────────────

interface Weighted {
  price: number;
  count: number;
}

export function weightedMedian(entries: Weighted[]): number | null {
  const sorted = entries.filter((entry) => entry.price > 0 && entry.count > 0).sort((a, b) => a.price - b.price);
  const total = sorted.reduce((sum, entry) => sum + entry.count, 0);
  if (total === 0) return null;
  let seen = 0;
  for (let i = 0; i < sorted.length; i++) {
    seen += sorted[i].count;
    if (seen * 2 > total) return sorted[i].price;
    // Exactly half on each side: the middle of the two neighbours.
    if (seen * 2 === total) return (sorted[i].price + sorted[i + 1].price) / 2;
  }
  return null;
}

// ── History ─────────────────────────────────────────────────────────

export function compactHistory(sales: SaleBucket[], usdRate: number, now = Date.now()): HistoryPoint[] {
  const today = Math.floor(now / 1000 / DAY);
  const groups = new Map<number, Weighted[]>();
  for (const sale of sales) {
    const day = Math.floor(sale.time / DAY);
    const key = today - day <= DAILY_DAYS ? day : Math.floor(day / OLD_BUCKET_DAYS) * OLD_BUCKET_DAYS;
    const group = groups.get(key);
    if (group) group.push(sale);
    else groups.set(key, [sale]);
  }
  return [...groups]
    .sort((a, b) => a[0] - b[0])
    .map(([day, group]) => [
      day,
      Math.max(1, Math.round(weightedMedian(group)! * 100 * usdRate)),
      group.reduce((sum, sale) => sum + sale.count, 0),
    ]);
}

// Days are stored as the distance from the previous point, which compresses well.
export function encodeHistory(history: SkinHistory): string {
  const packed = Object.fromEntries(
    Object.entries(history).map(([name, points]) => {
      let previous = 0;
      return [name, points.flatMap(([day, cents, sold]) => {
        const step = day - previous;
        previous = day;
        return [step, cents, sold];
      })];
    }),
  );
  return gzipSync(Buffer.from(JSON.stringify(packed)), { level: 9 }).toString('base64');
}

export function decodeHistory(encoded: string): SkinHistory {
  const packed = JSON.parse(gunzipSync(Buffer.from(encoded, 'base64')).toString('utf8')) as Record<string, number[]>;
  return Object.fromEntries(
    Object.entries(packed).map(([name, flat]) => {
      const points: HistoryPoint[] = [];
      let day = 0;
      for (let i = 0; i + 2 < flat.length; i += 3) {
        day += flat[i];
        points.push([day, flat[i + 1], flat[i + 2]]);
      }
      return [name, points];
    }),
  );
}

// ── Usual price and pace of sales ───────────────────────────────────

export interface MarketStats {
  // What a copy usually sells for, in USD cents.
  usualCents: number;
  sold30d: number;
  // Change of the weekly median against the same week a month earlier, as a
  // percentage; null when either week had too few sales to say.
  change30d: number | null;
}

// The usual price is the median of the last 15 sales, but none older than 60 days:
// for a skin that sells twice a month, 15 sales reach back to another market. With
// nothing that recent, the last 5 have to do.
//
// Chosen by predicting the median of the following three days from what was known
// before (42 skins, 277 versions, 1,771 predictions, December 2026). The average
// of the last 5 sales was off by 13.9% on average and more than 25% too high in
// 9.8% of cases; this is off by 8.7% and too high in 6.1%. Without the 60-day
// limit it does worse than the old average on skins selling under 10 a month.
const USUAL_SALES = 15;
const USUAL_MAX_DAYS = 60;
const FALLBACK_SALES = 5;
const MIN_WEEK_SALES = 5;

function salesBetween(sales: SaleBucket[], from: number, to: number): SaleBucket[] {
  return sales.filter((sale) => sale.time >= from && sale.time < to);
}

function medianOfLast(sales: SaleBucket[], limit: number, since: number): number | null {
  const recent: Weighted[] = [];
  let taken = 0;
  for (const sale of [...sales].sort((a, b) => b.time - a.time)) {
    if (taken >= limit || sale.time < since) break;
    const count = Math.min(sale.count, limit - taken);
    recent.push({ price: sale.price, count });
    taken += count;
  }
  return weightedMedian(recent);
}

export function marketStats(sales: SaleBucket[], usdRate: number, nowMs = Date.now()): MarketStats | null {
  const now = nowMs / 1000;
  const usual = medianOfLast(sales, USUAL_SALES, now - USUAL_MAX_DAYS * DAY) ?? medianOfLast(sales, FALLBACK_SALES, -Infinity);
  if (usual == null) return null;

  const sold = (window: SaleBucket[]) => window.reduce((sum, sale) => sum + sale.count, 0);
  const thisWeek = salesBetween(sales, now - 7 * DAY, Infinity);
  const monthAgo = salesBetween(sales, now - 37 * DAY, now - 30 * DAY);
  const comparable = sold(thisWeek) >= MIN_WEEK_SALES && sold(monthAgo) >= MIN_WEEK_SALES;

  return {
    usualCents: Math.max(1, Math.round(usual * 100 * usdRate)),
    sold30d: sold(salesBetween(sales, now - 30 * DAY, Infinity)),
    change30d: comparable
      ? Math.round((weightedMedian(thisWeek)! / weightedMedian(monthAgo)! - 1) * 1000) / 10
      : null,
  };
}
