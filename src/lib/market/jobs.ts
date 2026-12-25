// Background jobs as the cron routes and CLI scripts run them: take the job's
// lock, do one bounded slice of work, and record how it went.

import { type ImportStats, importMetadata } from '../metadata/import';
import { invalidateCatalog } from '../tradeup/catalog-db';
import {
  type DiscoveryResult,
  type MarketSyncResult,
  discoverySucceeded,
  marketSyncError,
  marketSyncSucceeded,
  runGroupDiscovery,
  runMarketSync,
} from './market-scan';
import { type DepthResult, runDepthCheck } from './depth';
import { type JobHealth, recordJobRun, withLock } from './state';

const DISCOVERY_LOCK = { key: 'lock:discovery', ttlMs: 6 * 60 * 1000 };
const SYNC_LOCK = { key: 'lock:sync', ttlMs: 6 * 60 * 1000 };
const METADATA_LOCK = { key: 'lock:metadata', ttlMs: 10 * 60 * 1000 };

export type JobOutcome<T> =
  | { status: 'skipped'; reason: string }
  | { status: 'ok' | 'failed'; result: T; health: JobHealth }
  | { status: 'crashed'; error: string; health: JobHealth };

const SKIPPED = { status: 'skipped', reason: 'Another run holds the lock' } as const;

export async function runDiscoveryJob(
  options: Parameters<typeof runGroupDiscovery>[0] = {},
): Promise<JobOutcome<DiscoveryResult>> {
  const outcome = await withLock(
    DISCOVERY_LOCK.key,
    DISCOVERY_LOCK.ttlMs,
    async (): Promise<JobOutcome<DiscoveryResult>> => {
      try {
        const result = await runGroupDiscovery(options);
        const ok = discoverySucceeded(result);
        const health = await recordJobRun('listings', {
          ok,
          error:
            result.error ??
            (result.stoppedBy === 'rate_limited' ? 'Rate limited by Steam' : `Stopped by ${result.stoppedBy}`),
          summary: { phase: 'discovery', ...result },
        });
        if (result.clearedUnlistedVariants > 0) invalidateCatalog();
        return { status: ok ? 'ok' : 'failed', result, health };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return {
          status: 'crashed',
          error: message,
          health: await recordJobRun('listings', { ok: false, error: message }),
        };
      }
    },
  );
  return outcome ?? SKIPPED;
}

// Each synced skin updates BOTH `prices` and `last_sold_avg`, so both job
// health records reflect the unified sync outcome.
export async function runMarketSyncJob(
  options: Parameters<typeof runMarketSync>[0] = {},
): Promise<JobOutcome<MarketSyncResult>> {
  const outcome = await withLock(
    SYNC_LOCK.key,
    SYNC_LOCK.ttlMs,
    async (): Promise<JobOutcome<MarketSyncResult>> => {
      try {
        const result = await runMarketSync(options);
        const ok = marketSyncSucceeded(result);
        const error = marketSyncError(result);
        const summary = { phase: 'sync', ...result };
        const [listingsHealth] = await Promise.all([
          recordJobRun('listings', { ok, error, summary }),
          recordJobRun('sales', { ok, error, summary }),
        ]);
        if (result.listingsWritten > 0 || result.salesWritten > 0 || result.unlistedMarked > 0) {
          invalidateCatalog();
        }
        return { status: ok ? 'ok' : 'failed', result, health: listingsHealth };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        const [listingsHealth] = await Promise.all([
          recordJobRun('listings', { ok: false, error: message }),
          recordJobRun('sales', { ok: false, error: message }),
        ]);
        return { status: 'crashed', error: message, health: listingsHealth };
      }
    },
  );
  return outcome ?? SKIPPED;
}

// Runs inside a slice that already holds the Steam lock. Order books sharpen
// figures the site can also show without them, so a failure here is logged and
// never stops the price sync that follows.
export async function runDepthJob(options: Parameters<typeof runDepthCheck>[0]): Promise<DepthResult | null> {
  try {
    const result = await runDepthCheck(options);
    if (result.checked.length > 0) invalidateCatalog();
    return result;
  } catch (error) {
    options.log?.(`Order book check failed: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}

export async function runMetadataJob(log?: (message: string) => void): Promise<JobOutcome<ImportStats>> {
  const outcome = await withLock(METADATA_LOCK.key, METADATA_LOCK.ttlMs, async (): Promise<JobOutcome<ImportStats>> => {
    try {
      const result = await importMetadata(log);
      const health = await recordJobRun('metadata', {
        ok: true,
        summary: { upserted: result.upserted, pruned: result.pruned, warnings: result.warnings },
      });
      invalidateCatalog({ metadata: true });
      return { status: 'ok', result, health };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { status: 'crashed', error: message, health: await recordJobRun('metadata', { ok: false, error: message }) };
    }
  });
  return outcome ?? SKIPPED;
}
