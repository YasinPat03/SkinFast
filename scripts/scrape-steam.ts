/**
 * Unified direct Steam scraper worker (the exact same pipeline as
 * `/api/cron/scrape-steam`, designed to run continuously on a dedicated-IP
 * host—VPS, Fly.io, Railway, Docker, or a local machine—so Steam's per-IP
 * rate-limit bucket is never shared with other Vercel tenants).
 *
 *   npx tsx scripts/scrape-steam.ts                    # run continuously (daemon mode)
 *   npx tsx scripts/scrape-steam.ts --once             # run one 4-minute slice and exit
 *   npx tsx scripts/scrape-steam.ts --discover         # force a fresh 20-page group discovery first
 *   npx tsx scripts/scrape-steam.ts --interval-ms 15000
 *
 * When running this worker 24/7 on a dedicated IP, set
 * `SCRAPER_DISABLE_VERCEL_CRON=1` in Vercel so only this host talks to Steam.
 */
import './env';
import sql from '../src/lib/db';
import { hasGroupIds } from '../src/lib/market/group-cache';
import { runDepthJob, runDiscoveryJob, runMarketSyncJob } from '../src/lib/market/jobs';
import { DISCOVERY_STATE_KEYS, SYNC_FETCH_RESERVE_MS } from '../src/lib/market/market-scan';
import { decideSlice, syncAfterDiscovery } from '../src/lib/market/scheduler';
import { getStates, setStates, withLock } from '../src/lib/market/state';
import {
  STEAM_LOCK_KEY,
  STEAM_LOCK_TTL_MS,
  applyAdaptiveSteamInterval,
  getSteamCooldown,
  noteRateLimited,
  noteSteamOk,
} from '../src/lib/market/steam-guard';
import { setSteamIntervalMs, sleep } from '../src/lib/steam/http';

const SLICE_MS = 240_000;
const MIN_SYNC_BUDGET_MS = SYNC_FETCH_RESERVE_MS + 10_000;
const LOCK_WAIT_MS = 30_000;
const IDLE_SLEEP_MS = 5 * 60 * 1000;

function argValue(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function envInt(name: string, fallback: number): number {
  const parsed = Number.parseInt(process.env[name] ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

async function runOneSlice(options: {
  listingsStaleHours: number;
  salesStaleHours: number;
  discoveryIntervalHours: number;
  overrideIntervalMs: number | null;
}): Promise<{ caughtUp: boolean; cooldownUntil: Date | null; lockedOut: boolean }> {
  let caughtUp = false;
  let cooldownUntil: Date | null = null;

  const ran = await withLock(STEAM_LOCK_KEY, STEAM_LOCK_TTL_MS, async () => {
    const deadline = Date.now() + SLICE_MS;
    const intervalMs = options.overrideIntervalMs != null
      ? setSteamIntervalMs(options.overrideIntervalMs)
      : await applyAdaptiveSteamInterval();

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
      discoveryIntervalHours: options.discoveryIntervalHours,
    });

    if (choice === 'cooldown') {
      cooldownUntil = cooldown.until;
      console.log(`[worker] Cooling down until ${cooldown.until?.toISOString()} (interval ${intervalMs}ms)`);
      return;
    }

    let cleanRequests = 0;
    let rateLimited = false;
    let retryAfterMs: number | null = null;
    let discoveryLeavesRoom = false;

    if (choice === 'discovery') {
      const outcome = await runDiscoveryJob({
        budgetMs: deadline - Date.now(),
        log: (msg) => console.log(`[discovery] ${msg}`),
      });
      if ('result' in outcome) {
        cleanRequests += outcome.result.pagesFetched;
        if (outcome.result.stoppedBy === 'rate_limited') {
          rateLimited = true;
          retryAfterMs = outcome.result.retryAfterMs;
        }
      }
      discoveryLeavesRoom = syncAfterDiscovery({
        status: outcome.status,
        completed: 'result' in outcome && outcome.result.completedDiscovery,
        rateLimited,
      });
    }

    if (choice === 'sync') {
      const depth = await runDepthJob({
        maxRequests: envInt('DEPTH_CHECKS_PER_RUN', 2),
        budgetMs: deadline - Date.now() - MIN_SYNC_BUDGET_MS,
        log: (msg) => console.log(`[depth] ${msg}`),
      });
      cleanRequests += depth?.requests ?? 0;
      if (depth?.rateLimited) {
        rateLimited = true;
        retryAfterMs = depth.retryAfterMs;
      }
    }

    const syncBudget = deadline - Date.now();
    if (!rateLimited && (choice === 'sync' || discoveryLeavesRoom) && syncBudget >= MIN_SYNC_BUDGET_MS) {
      const outcome = await runMarketSyncJob({
        budgetMs: syncBudget,
        listingsStaleHours: options.listingsStaleHours,
        salesStaleHours: options.salesStaleHours,
        log: (msg) => console.log(`[sync] ${msg}`),
      });
      if ('result' in outcome) {
        cleanRequests += outcome.result.pagesFetched;
        caughtUp = outcome.result.caughtUp;
        if (outcome.result.rateLimited) {
          rateLimited = true;
          retryAfterMs = outcome.result.retryAfterMs;
        }
      }
    }

    if (rateLimited) {
      const next = await noteRateLimited(retryAfterMs);
      cooldownUntil = next.until;
      console.log(`[worker] 429 from Steam; backing off until ${next.until.toISOString()} (interval ${next.intervalMs}ms)`);
    } else if (cleanRequests > 0) {
      const nextInterval = await noteSteamOk(cleanRequests);
      console.log(`[worker] Slice done: ${cleanRequests} Steam requests (interval ${nextInterval}ms)`);
    }
  });

  return { caughtUp, cooldownUntil, lockedOut: ran === null };
}

async function main() {
  const once = process.argv.includes('--once');
  const forceDiscover = process.argv.includes('--discover');
  const listingsStaleHours = Number.parseInt(argValue('--listings-stale-hours') ?? '', 10) || envInt('LISTINGS_STALE_HOURS', 12);
  const salesStaleHours = Number.parseInt(argValue('--sales-stale-hours') ?? '', 10) || envInt('SALES_STALE_HOURS', 24);
  const discoveryIntervalHours = envInt('DISCOVERY_INTERVAL_HOURS', 12);
  const rawInterval = argValue('--interval-ms');
  const overrideIntervalMs = rawInterval ? Number.parseInt(rawInterval, 10) : null;

  if (forceDiscover) {
    await setStates({
      [DISCOVERY_STATE_KEYS.offset]: '0',
      [DISCOVERY_STATE_KEYS.startedAt]: '',
      [DISCOVERY_STATE_KEYS.lastCompletedAt]: '',
    });
    console.log('[worker] Forced fresh group discovery on this run.');
  }

  let stopping = false;
  const onSignal = (sig: string) => {
    if (stopping) return;
    stopping = true;
    console.log(`[worker] Received ${sig}; stopping after the current slice...`);
  };
  process.on('SIGINT', () => onSignal('SIGINT'));
  process.on('SIGTERM', () => onSignal('SIGTERM'));

  while (!stopping) {
    const { caughtUp, cooldownUntil, lockedOut } = await runOneSlice({
      listingsStaleHours,
      salesStaleHours,
      discoveryIntervalHours,
      overrideIntervalMs,
    });

    if (once || stopping) break;

    if (lockedOut) {
      console.log(`[worker] Another worker holds ${STEAM_LOCK_KEY}; retrying in ${LOCK_WAIT_MS / 1000}s...`);
      await sleep(LOCK_WAIT_MS);
    } else if (cooldownUntil) {
      const waitMs = Math.max(5_000, cooldownUntil.getTime() - Date.now() + 2_000);
      console.log(`[worker] Sleeping ${Math.round(waitMs / 1000)}s until Steam cooldown ends...`);
      await sleep(waitMs);
    } else if (caughtUp) {
      console.log(`[worker] All skins caught up; sleeping ${IDLE_SLEEP_MS / 1000}s...`);
      await sleep(IDLE_SLEEP_MS);
    }
  }
}

main()
  .catch((error) => {
    console.error('[worker] Fatal error:', error);
    process.exitCode = 1;
  })
  .finally(() => sql.end());
