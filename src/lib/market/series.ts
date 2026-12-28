// Turns stored price history into the points of a chart. Safe to import from the
// browser.

import type { HistoryPoint } from './history';

export type HistoryRange = '1m' | '3m' | '1y' | 'all';

// Longer ranges use wider buckets, so a line never has more points than pixels
// and "copies sold" always counts the same number of days.
export const RANGES: Record<HistoryRange, { days: number; bucketDays: number; label: string; per: string }> = {
  '1m': { days: 30, bucketDays: 1, label: '1M', per: 'a day' },
  '3m': { days: 90, bucketDays: 1, label: '3M', per: 'a day' },
  '1y': { days: 364, bucketDays: 7, label: '1Y', per: 'a week' },
  all: { days: Infinity, bucketDays: 30, label: 'All', per: 'every 30 days' },
};

export interface SeriesPoint {
  // First day of the bucket, in days since 1970.
  day: number;
  cents: number;
  sold: number;
}

// The price of a bucket is the median of its days, weighted by copies sold.
function medianPrice(points: HistoryPoint[]): number {
  const sorted = [...points].sort((a, b) => a[1] - b[1]);
  const half = sorted.reduce((sum, point) => sum + point[2], 0) / 2;
  let seen = 0;
  for (const [, cents, sold] of sorted) {
    seen += sold;
    if (seen >= half) return cents;
  }
  return sorted[sorted.length - 1][1];
}

export function toSeries(points: HistoryPoint[], range: HistoryRange, today: number): SeriesPoint[] {
  const { days, bucketDays } = RANGES[range];
  const buckets = new Map<number, HistoryPoint[]>();
  for (const point of points) {
    if (today - point[0] >= days) continue;
    // Counted back from today, except for "all", whose older points already sit
    // on a fixed 30-day grid.
    const key = range === 'all'
      ? Math.floor(point[0] / bucketDays) * bucketDays
      : today - Math.floor((today - point[0]) / bucketDays) * bucketDays - (bucketDays - 1);
    const bucket = buckets.get(key);
    if (bucket) bucket.push(point);
    else buckets.set(key, [point]);
  }
  return [...buckets]
    .sort((a, b) => a[0] - b[0])
    .map(([day, bucket]) => ({ day, cents: medianPrice(bucket), sold: bucket.reduce((sum, point) => sum + point[2], 0) }));
}

// Round values that cover the range, about `count` of them, at least `minStep` apart.
export function niceTicks(min: number, max: number, minStep = 1, count = 4): number[] {
  if (max <= min) {
    const pad = Math.max(minStep, max * 0.1);
    return niceTicks(Math.max(0, min - pad), max + pad, minStep, count);
  }
  const rough = (max - min) / count;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(minStep, [1, 2, 5, 10].map((factor) => factor * power).find((size) => size >= rough) ?? 10 * power);
  const ticks: number[] = [];
  for (let tick = Math.floor(min / step) * step; ; tick += step) {
    ticks.push(tick);
    if (tick >= max) return ticks;
  }
}
