/**
 * Group discovery + listing-price refresh from the command line.
 *
 * Steam retired `/market/search/render/` (HTTP 404). Discovery now uses
 * `/market/actions?q=Search` (~20 requests total to cache every active skin's
 * bucket group id), and `scripts/scrape-steam.ts` updates both listing prices
 * and last-5-sold averages in one pass.
 *
 *   npx tsx scripts/scrape-prices.ts                 # run group discovery to completion
 *   npx tsx scripts/scrape-prices.ts --max-pages 5   # stop after 5 discovery pages
 *   npx tsx scripts/scrape-prices.ts --restart       # restart discovery from offset 0
 */
import './env';
import sql from '../src/lib/db';
import { runDiscoveryJob } from '../src/lib/market/jobs';
import { DISCOVERY_STATE_KEYS } from '../src/lib/market/market-scan';
import { setStates } from '../src/lib/market/state';
import { applyAdaptiveSteamInterval, noteRateLimited, noteSteamOk } from '../src/lib/market/steam-guard';
import { sleep } from '../src/lib/steam/http';

const SLICE_MS = 240_000;
const LOCK_WAIT_MS = 30_000;
const MAX_LOCK_WAITS = 12;
const MAX_RATE_LIMIT_PAUSES = 10;

function argValue(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

async function main() {
  const maxPages = argValue('--max-pages') ? Number.parseInt(argValue('--max-pages')!, 10) : Infinity;
  if (process.argv.includes('--restart')) {
    await setStates({
      [DISCOVERY_STATE_KEYS.offset]: '0',
      [DISCOVERY_STATE_KEYS.startedAt]: '',
      [DISCOVERY_STATE_KEYS.seenGroups]: '[]',
    });
    console.log('Starting a fresh group discovery pass from offset 0.');
  }

  let pagesLeft = maxPages;
  let pauses = 0;
  let lockWaits = 0;
  let groupsSeen = 0;

  while (pagesLeft > 0) {
    await applyAdaptiveSteamInterval();
    const outcome = await runDiscoveryJob({
      maxPages: pagesLeft,
      budgetMs: SLICE_MS,
      log: (message) => console.log(message),
    });

    if (outcome.status === 'skipped') {
      if (++lockWaits > MAX_LOCK_WAITS) {
        console.log('Another discovery run has held the lock for several minutes. Try again later.');
        break;
      }
      console.log('Another discovery run is active; waiting...');
      await sleep(LOCK_WAIT_MS);
      continue;
    }
    lockWaits = 0;
    if (outcome.status === 'crashed') {
      console.error(`Discovery crashed: ${outcome.error}`);
      process.exitCode = 1;
      break;
    }

    const { result } = outcome;
    pagesLeft -= result.pagesFetched;
    groupsSeen += result.groupsSeen;

    if (result.completedDiscovery) {
      await noteSteamOk(result.pagesFetched);
      console.log(
        `\nDiscovery complete: ${result.groupIdsCached} group ids cached, ${result.clearedUnlistedVariants} vanished variants cleared.`,
      );
      if (result.sweepSkipped) console.log(`Note: ${result.sweepSkipped}.`);
      break;
    }
    if (result.stoppedBy === 'budget') {
      if (result.pagesFetched > 0) await noteSteamOk(result.pagesFetched);
      continue;
    }
    if (result.stoppedBy === 'rate_limited' && pauses < MAX_RATE_LIMIT_PAUSES) {
      pauses++;
      const next = await noteRateLimited(result.retryAfterMs);
      const waitMs = Math.max(30_000, next.until.getTime() - Date.now());
      console.log(`Rate limited by Steam. Pausing ${Math.round(waitMs / 1000)}s (${pauses}/${MAX_RATE_LIMIT_PAUSES})...`);
      await sleep(waitMs);
      continue;
    }
    if (result.stoppedBy !== 'max_pages') {
      console.log(
        `Stopped: ${result.stoppedBy}${result.error ? ` (${result.error})` : ''}. Run again to continue from offset ${result.offset}.`,
      );
      if (outcome.status === 'failed') process.exitCode = 1;
    }
    break;
  }

  console.log(`\n${groupsSeen} active market groups seen this run.`);
}

main()
  .catch((error) => {
    console.error('Discovery failed:', error);
    process.exitCode = 1;
  })
  .finally(() => sql.end());
