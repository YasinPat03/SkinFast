import { NextRequest, NextResponse } from 'next/server';
import { envInt, rejectUnauthorizedCron } from '@/lib/cron-auth';
import { hasGroupIds } from '@/lib/market/group-cache';
import type { DepthResult } from '@/lib/market/depth';
import { type JobOutcome, runDepthJob, runDiscoveryJob, runMarketSyncJob } from '@/lib/market/jobs';
import {
  DISCOVERY_STATE_KEYS,
  type DiscoveryResult,
  type MarketSyncResult,
  SYNC_FETCH_RESERVE_MS,
} from '@/lib/market/market-scan';
import { decideSlice, syncAfterDiscovery } from '@/lib/market/scheduler';
import { getStates, withLock } from '@/lib/market/state';
import {
  STEAM_LOCK_KEY,
  STEAM_LOCK_TTL_MS,
  applyAdaptiveSteamInterval,
  getSteamCooldown,
  noteRateLimited,
  noteSteamOk,
} from '@/lib/market/steam-guard';

// The only cron that talks to Steam. Each run takes `lock:steam`, applies the
// adaptive per-IP interval, and runs either:
//   - `discovery` (~20 requests to `/market/actions?q=Search` once every 12h
//     to cache every active skin's `market_bucket_group_id`), or
//   - `sync` (serial `/market/listings/730/<groupId>` fetches updating BOTH
//     every wear's lowest active listing AND its sale history in 1 request),
//     after reading a few order books for the contracts at the top of the board.
export const maxDuration = 300;

// Leaves headroom under maxDuration for the last request and final DB writes.
const BUDGET_MS = 270_000;
// Only start a trailing sync slice if there is enough budget for at least one
// listing-group download (aligned with `SYNC_FETCH_RESERVE_MS`).
const MIN_SYNC_BUDGET_MS = SYNC_FETCH_RESERVE_MS + 10_000;

const log = (message: string) => console.log(`[scrape-steam] ${message}`);

type DiscoveryOutcome = JobOutcome<DiscoveryResult>;
type SyncOutcome = JobOutcome<MarketSyncResult>;

interface SliceReport {
  choice: 'disabled' | 'cooldown' | 'discovery' | 'sync';
  interval_ms?: number;
  cooldown_until?: string;
  discovery?: DiscoveryOutcome;
  depth?: DepthResult | null;
  sync?: SyncOutcome;
  rate_limited?: boolean;
}

const discoveryRateLimited = (outcome: DiscoveryOutcome) =>
  'result' in outcome && outcome.result.stoppedBy === 'rate_limited';
const syncRateLimited = (outcome: SyncOutcome) => 'result' in outcome && outcome.result.rateLimited;

function cronDisabled(): boolean {
  const value = process.env.SCRAPER_DISABLE_VERCEL_CRON?.trim().toLowerCase();
  return value === '1' || value === 'true';
}

async function runSlice(): Promise<SliceReport> {
  const deadline = Date.now() + BUDGET_MS;
  const intervalMs = await applyAdaptiveSteamInterval();
  const [cooldown, state, hasGroupCache] = await Promise.all([
    getSteamCooldown(),
    getStates([DISCOVERY_STATE_KEYS.startedAt, DISCOVERY_STATE_KEYS.lastCompletedAt]),
    hasGroupIds(),
  ]);

  const choice = decideSlice({
    now: Date.now(),
    cooldownUntil: cooldown.until?.getTime() ?? null,
    discoveryStartedAt: state[DISCOVERY_STATE_KEYS.startedAt] || null,
    lastDiscoveryCompletedAt: state[DISCOVERY_STATE_KEYS.lastCompletedAt] || null,
    hasGroupCache,
    discoveryIntervalHours: envInt('DISCOVERY_INTERVAL_HOURS', 12),
  });

  if (choice === 'cooldown') {
    log(`Steam cooldown until ${cooldown.until?.toISOString()}; not sending requests`);
    return { choice, interval_ms: intervalMs, cooldown_until: cooldown.until?.toISOString() };
  }

  const report: SliceReport = { choice, interval_ms: intervalMs };
  let cleanRequests = 0;
  let retryAfterMs: number | null = null;

  if (choice === 'discovery') {
    report.discovery = await runDiscoveryJob({
      budgetMs: deadline - Date.now(),
      maxPages: envInt('DISCOVERY_MAX_PAGES_PER_RUN', 25),
      log,
    });
    if ('result' in report.discovery) {
      cleanRequests += report.discovery.result.pagesFetched;
      if (discoveryRateLimited(report.discovery)) {
        report.rate_limited = true;
        retryAfterMs = report.discovery.result.retryAfterMs;
      }
    }
  }

  if (choice === 'sync') {
    report.depth = await runDepthJob({
      maxRequests: envInt('DEPTH_CHECKS_PER_RUN', 2),
      budgetMs: deadline - Date.now() - MIN_SYNC_BUDGET_MS,
      log,
    });
    cleanRequests += report.depth?.requests ?? 0;
    if (report.depth?.rateLimited) {
      report.rate_limited = true;
      retryAfterMs = report.depth.retryAfterMs;
    }
  }

  // Run unified skin sync when discovery is not due, or with any remaining
  // budget after a discovery pass finishes or fails.
  const discoveryLeavesRoom = !!report.discovery && syncAfterDiscovery({
    status: report.discovery.status,
    completed: 'result' in report.discovery && report.discovery.result.completedDiscovery,
    rateLimited: discoveryRateLimited(report.discovery),
  });
  const syncBudget = deadline - Date.now();
  if (!report.rate_limited && (choice === 'sync' || discoveryLeavesRoom) && syncBudget >= MIN_SYNC_BUDGET_MS) {
    report.sync = await runMarketSyncJob({
      budgetMs: syncBudget,
      listingsStaleHours: envInt('LISTINGS_STALE_HOURS', 12),
      salesStaleHours: envInt('SALES_STALE_HOURS', 24),
      log,
    });
    if ('result' in report.sync) {
      cleanRequests += report.sync.result.pagesFetched;
      if (syncRateLimited(report.sync)) {
        report.rate_limited = true;
        retryAfterMs = report.sync.result.retryAfterMs;
      }
    }
  }

  if (report.rate_limited) {
    const next = await noteRateLimited(retryAfterMs);
    report.cooldown_until = next.until.toISOString();
    report.interval_ms = next.intervalMs;
    log(`Rate limited by Steam; backing off until ${report.cooldown_until} (interval now ${next.intervalMs}ms)`);
  } else if (cleanRequests > 0) {
    report.interval_ms = await noteSteamOk(cleanRequests);
  }

  return report;
}

export async function GET(request: NextRequest) {
  const rejected = rejectUnauthorizedCron(request);
  if (rejected) return rejected;

  // Set SCRAPER_DISABLE_VERCEL_CRON=1 when running `scripts/scrape-steam.ts` on
  // a dedicated static-IP worker so Vercel's shared egress IPs never hit Steam.
  if (cronDisabled()) {
    return NextResponse.json({ choice: 'disabled', reason: 'SCRAPER_DISABLE_VERCEL_CRON is enabled' });
  }

  const report = await withLock(STEAM_LOCK_KEY, STEAM_LOCK_TTL_MS, runSlice);
  if (!report) return NextResponse.json({ status: 'skipped', reason: `Another run holds ${STEAM_LOCK_KEY}` });

  // Always 200 for a handled slice; the body and job health records carry the
  // outcome. A crash is the only 500.
  const crashed = report.discovery?.status === 'crashed' || report.sync?.status === 'crashed';
  return NextResponse.json(report, { status: crashed ? 500 : 200 });
}
