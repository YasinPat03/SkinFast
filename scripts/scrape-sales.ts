/**
 * Unified skin sync (lowest active listings + last-5-sold averages) from the
 * command line. Uses cached Steam bucket group ids to fetch each skin in one
 * direct GET without a 302 redirect.
 *
 *   npx tsx scripts/scrape-sales.ts                    # one slice (4 minutes)
 *   npx tsx scripts/scrape-sales.ts --loop             # keep going until nothing is due
 *   npx tsx scripts/scrape-sales.ts --max 20           # at most 20 skins
 *   npx tsx scripts/scrape-sales.ts --stale-hours 12   # refresh anything older than 12h
 */
import './env';
import sql from '../src/lib/db';
import { runMarketSyncJob } from '../src/lib/market/jobs';
import { applyAdaptiveSteamInterval, noteRateLimited, noteSteamOk } from '../src/lib/market/steam-guard';
import { sleep } from '../src/lib/steam/http';

const MAX_RATE_LIMIT_PAUSES = 10;
const LOCK_WAIT_MS = 30_000;
const MAX_LOCK_WAITS = 12;

function argValue(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

async function main() {
  const loop = process.argv.includes('--loop');
  const staleHours = Number.parseInt(argValue('--stale-hours') ?? '24', 10);
  let remaining = argValue('--max') ? Number.parseInt(argValue('--max')!, 10) : Infinity;
  const totals = { pages: 0, items: 0, listings: 0, sales: 0, failures: 0 };
  let pauses = 0;
  let lockWaits = 0;

  while (remaining > 0) {
    await applyAdaptiveSteamInterval();
    const outcome = await runMarketSyncJob({
      budgetMs: 240_000,
      maxFetches: remaining,
      listingsStaleHours: Math.min(staleHours, 12),
      salesStaleHours: staleHours,
      log: (message) => console.log(message),
    });

    if (outcome.status === 'skipped') {
      if (++lockWaits > MAX_LOCK_WAITS) {
        console.log('Another sync has held the lock for several minutes. Try again later.');
        break;
      }
      console.log('Another sync is running; waiting for it to finish its slice...');
      await sleep(LOCK_WAIT_MS);
      continue;
    }
    lockWaits = 0;
    if (outcome.status === 'crashed') {
      console.error(`Sync crashed: ${outcome.error}`);
      process.exitCode = 1;
      break;
    }

    const { result } = outcome;
    totals.pages += result.pagesFetched;
    totals.items += result.itemsUpdated;
    totals.listings += result.listingsWritten;
    totals.sales += result.salesWritten;
    totals.failures += result.failures;
    remaining -= Math.max(result.pagesFetched, 1);
    console.log(
      `[slice] ${result.itemsUpdated} skins updated (${result.listingsWritten} prices, ${result.salesWritten} sales), ` +
        `${result.noData} without data, ${result.currencySkipped} unconvertible, ${result.failures} failed`,
    );

    if (result.caughtUp) {
      if (result.pagesFetched > 0) await noteSteamOk(result.pagesFetched);
      console.log('Nothing else is due.');
      break;
    }
    if (result.rateLimited) {
      const next = await noteRateLimited(result.retryAfterMs);
      if (!loop || pauses >= MAX_RATE_LIMIT_PAUSES) {
        console.log(`Rate limited by Steam (cooldown until ${next.until.toISOString()}). Run again later.`);
        break;
      }
      pauses++;
      const waitMs = Math.max(30_000, next.until.getTime() - Date.now());
      console.log(`Rate limited by Steam. Pausing ${Math.round(waitMs / 1000)}s (${pauses}/${MAX_RATE_LIMIT_PAUSES})...`);
      await sleep(waitMs);
      continue;
    }
    if (result.pagesFetched > 0) await noteSteamOk(result.pagesFetched);
    if (outcome.status === 'failed') {
      console.error(`Stopping: ${outcome.health.last_error}`);
      process.exitCode = 1;
      break;
    }
    if (!loop) break;
  }

  console.log(
    `\nDone: ${totals.pages} pages, ${totals.items} skins updated, ${totals.listings} prices and ${totals.sales} sales written, ${totals.failures} failures.`,
  );
}

main()
  .catch((error) => {
    console.error('Sync failed:', error);
    process.exitCode = 1;
  })
  .finally(() => sql.end());
