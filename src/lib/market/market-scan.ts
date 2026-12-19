// Unified direct Steam market scanner:
//   1. `runGroupDiscovery`: walks `/market/actions?q=Search` (100 groups/page,
//      ~20 requests total for all active CS2 skins) to cache every skin's
//      `market_bucket_group_id` (`G...`) and sweep skins that have been absent
//      across two consecutive complete discovery passes.
//   2. `runMarketSync`: walks skins oldest-first (serially, never bursting) and
//      fetches `/market/listings/730/<groupId>` once per skin—updating BOTH
//      every wear's lowest active listing (`prices`) AND every wear's
//      last-5-sold average (`last_sold_avg`) in a single HTTP request.

import { SteamHttpError, SteamRateLimitError, sleep } from '../steam/http';
import { PAGE_TIMEOUT_MS, USD_CURRENCY_ID, fetchListingGroup } from '../steam/listing-page';
import { SEARCH_PAGE_SIZE, type SearchPage, TRACKED_TYPE_TAGS, buildSearchQuery, fetchSearchPage } from '../steam/search';
import { deriveUsdRate, type FxPair } from './fx';
import { storeUsdRate } from './fx-store';
import { getGroupId, loadGroupIds, patchGroupIds, saveGroupIds } from './group-cache';
import { syncListingGroup } from './group-sync';
import { getJsonState, getStates, setState, setStates } from './state';
import {
  type MarketSyncCandidate,
  listSkinsWithListedVariants,
  loadMarketItemByName,
  markSkinsUnlisted,
  nextItemsForMarketSync,
  pickCalibrationItems,
  pickGroupEntryVariant,
} from './store';

export const DISCOVERY_STATE_KEYS = {
  offset: 'discovery:offset',
  startedAt: 'discovery:started_at',
  lastCompletedAt: 'discovery:last_completed_at',
  totalGroups: 'discovery:total_groups',
  seenGroups: 'discovery:seen_groups',
  unseenOnce: 'discovery:unseen_once',
  stuck: 'discovery:stuck',
} as const;

const SKIP_KEY = 'market:skip';
// A skin that could not be read is not retried for this long.
const SKIP_MS = 6 * 60 * 60 * 1000;
const TRANSIENT_RETRY_MS = 5_000;
const DISCOVERY_PAGE_RESERVE_MS = 35_000;
// Time one listing-group download + DB write needs. Exported so the cron route
// never starts a trailing sync window that would immediately exit with 0 fetches.
export const SYNC_FETCH_RESERVE_MS = PAGE_TIMEOUT_MS + 10_000;
const MAX_STUCK_RUNS = 3;
const MAX_CONSECUTIVE_FAILURES = 3;
const MIN_DISCOVERY_COVERAGE = 0.9;
const MAX_SWEEP_SHARE = 0.2;
const QUEUE_BATCH = 60;

// ── Phase 1: Group Discovery (~20 requests total) ───────────────────

export type DiscoveryStop = 'complete' | 'budget' | 'max_pages' | 'rate_limited' | 'empty_page' | 'error';

export interface DiscoveryResult {
  pagesFetched: number;
  groupsSeen: number;
  groupIdsCached: number;
  startOffset: number;
  offset: number;
  totalGroups: number | null;
  stoppedBy: DiscoveryStop;
  completedDiscovery: boolean;
  clearedUnlistedVariants: number;
  sweepSkipped: string | null;
  retryAfterMs: number | null;
  error: string | null;
}

// Retry transient 5xx / network errors once. Never retry 4xx (including 404
// and 429): 404 means the endpoint/query is invalid, and 429 ends the slice
// immediately so the adaptive guard can back off.
async function fetchSearchWithRetry(start: number): Promise<SearchPage> {
  try {
    return await fetchSearchPage({ start, count: SEARCH_PAGE_SIZE, typeTags: TRACKED_TYPE_TAGS });
  } catch (error) {
    if (error instanceof SteamRateLimitError) throw error;
    if (error instanceof SteamHttpError && !error.retryable) throw error;
    if (!(error instanceof SteamHttpError)) throw error;
    await sleep(TRANSIENT_RETRY_MS);
    return fetchSearchPage({ start, count: SEARCH_PAGE_SIZE, typeTags: TRACKED_TYPE_TAGS });
  }
}

async function finishDiscoverySweep(
  seenNames: Set<string>,
  totalGroups: number,
  prevUnseenOnce: string[] | null,
): Promise<{ clearedVariants: number; skipped: string | null; nextUnseenOnce: string[] }> {
  let clearedVariants = 0;
  let skipped: string | null = null;
  let nextUnseenOnce: string[] = [];

  if (seenNames.size < totalGroups * MIN_DISCOVERY_COVERAGE) {
    skipped = `discovery only saw ${seenNames.size} of ${totalGroups} groups`;
    return { clearedVariants, skipped, nextUnseenOnce: prevUnseenOnce ?? [] };
  }

  const listedSkins = await listSkinsWithListedVariants();
  const missingNow = listedSkins.filter((name) => !seenNames.has(name));
  nextUnseenOnce = missingNow;

  if (!prevUnseenOnce) {
    skipped = 'first completed discovery pass; vanished skins are cleared from the second one on';
  } else {
    const prevSet = new Set(prevUnseenOnce);
    const vanishedTwice = missingNow.filter((name) => prevSet.has(name));
    if (vanishedTwice.length > Math.max(50, listedSkins.length * MAX_SWEEP_SHARE)) {
      skipped = `${vanishedTwice.length} of ${listedSkins.length} listed skins were absent in two passes; too many to be real`;
    } else if (vanishedTwice.length > 0) {
      clearedVariants = await markSkinsUnlisted(vanishedTwice);
    }
  }

  return { clearedVariants, skipped, nextUnseenOnce };
}

export async function runGroupDiscovery(
  options: { maxPages?: number; budgetMs?: number; log?: (message: string) => void } = {},
): Promise<DiscoveryResult> {
  const { maxPages = Infinity, budgetMs = 240_000, log = () => {} } = options;
  const deadline = Date.now() + budgetMs;

  const [state, groupIds] = await Promise.all([
    getStates(Object.values(DISCOVERY_STATE_KEYS)),
    loadGroupIds(),
  ]);

  let offset = Number.parseInt(state[DISCOVERY_STATE_KEYS.offset] ?? '0', 10) || 0;
  let startedAt = state[DISCOVERY_STATE_KEYS.startedAt] || '';
  let seenNames: Set<string>;
  try {
    const parsed = JSON.parse(state[DISCOVERY_STATE_KEYS.seenGroups] || '[]');
    seenNames = new Set(Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : []);
  } catch {
    seenNames = new Set();
  }

  let prevUnseenOnce: string[] | null = null;
  if (state[DISCOVERY_STATE_KEYS.unseenOnce]) {
    try {
      const parsed = JSON.parse(state[DISCOVERY_STATE_KEYS.unseenOnce]);
      if (Array.isArray(parsed)) prevUnseenOnce = parsed.filter((v): v is string => typeof v === 'string');
    } catch {
      prevUnseenOnce = null;
    }
  }

  if (offset === 0 || !startedAt) {
    offset = 0;
    startedAt = new Date().toISOString();
    seenNames = new Set();
    await setStates({
      [DISCOVERY_STATE_KEYS.offset]: '0',
      [DISCOVERY_STATE_KEYS.startedAt]: startedAt,
      [DISCOVERY_STATE_KEYS.seenGroups]: '[]',
    });
  }

  const result: DiscoveryResult = {
    pagesFetched: 0,
    groupsSeen: 0,
    groupIdsCached: Object.keys(groupIds).length,
    startOffset: offset,
    offset,
    totalGroups: null,
    stoppedBy: 'max_pages',
    completedDiscovery: false,
    clearedUnlistedVariants: 0,
    sweepSkipped: null,
    retryAfterMs: null,
    error: null,
  };

  let groupIdsDirty = false;
  log(`Discovering Steam market groups from offset ${offset}`);

  try {
    while (result.pagesFetched < maxPages) {
      if (Date.now() + DISCOVERY_PAGE_RESERVE_MS > deadline) {
        result.stoppedBy = 'budget';
        break;
      }

      let page: SearchPage;
      try {
        page = await fetchSearchWithRetry(offset);
      } catch (error) {
        if (error instanceof SteamRateLimitError) {
          result.stoppedBy = 'rate_limited';
          result.retryAfterMs = error.retryAfterMs;
        } else {
          result.stoppedBy = 'error';
        }
        result.error = error instanceof Error ? error.message : String(error);
        break;
      }

      result.pagesFetched++;
      result.totalGroups = page.totalCount;

      if (page.resultCount === 0) {
        if (offset >= page.totalCount) {
          result.completedDiscovery = true;
          result.stoppedBy = 'complete';
          break;
        }
        let stuck: { offset: number; runs: number } = { offset, runs: 0 };
        try {
          const parsed = JSON.parse(state[DISCOVERY_STATE_KEYS.stuck] || 'null');
          if (parsed && parsed.offset === offset) stuck = parsed;
        } catch {
          // ignore unreadable marker
        }
        stuck.runs++;
        if (stuck.runs >= MAX_STUCK_RUNS) {
          offset += SEARCH_PAGE_SIZE;
          result.offset = offset;
          await setStates({ [DISCOVERY_STATE_KEYS.offset]: String(offset), [DISCOVERY_STATE_KEYS.stuck]: '' });
          log(`Empty discovery page ${stuck.runs} runs in a row; stepping to offset ${offset}`);
        } else {
          await setStates({ [DISCOVERY_STATE_KEYS.stuck]: JSON.stringify(stuck) });
        }
        result.stoppedBy = 'empty_page';
        result.error = `Steam returned an empty discovery page at offset ${stuck.offset} of ${page.totalCount}`;
        break;
      }

      for (const group of page.groups) {
        seenNames.add(group.groupName);
        if (group.groupId && groupIds[group.groupName] !== group.groupId) {
          groupIds[group.groupName] = group.groupId;
          groupIdsDirty = true;
        }
      }

      result.groupsSeen += page.groups.length;
      offset += page.resultCount;
      result.offset = offset;
      await setStates({
        [DISCOVERY_STATE_KEYS.offset]: String(offset),
        [DISCOVERY_STATE_KEYS.totalGroups]: String(page.totalCount),
        [DISCOVERY_STATE_KEYS.seenGroups]: JSON.stringify([...seenNames]),
      });
      log(`Discovery page ${result.pagesFetched}: ${offset}/${page.totalCount} groups (${Object.keys(groupIds).length} ids cached)`);

      if (offset >= page.totalCount) {
        result.completedDiscovery = true;
        result.stoppedBy = 'complete';
        break;
      }
    }

    if (groupIdsDirty) {
      await saveGroupIds(groupIds);
      result.groupIdsCached = Object.keys(groupIds).length;
    }

    if (result.completedDiscovery && result.totalGroups != null) {
      const sweep = await finishDiscoverySweep(seenNames, result.totalGroups, prevUnseenOnce);
      result.clearedUnlistedVariants = sweep.clearedVariants;
      result.sweepSkipped = sweep.skipped;
      const nowIso = new Date().toISOString();
      await setStates({
        [DISCOVERY_STATE_KEYS.offset]: '0',
        [DISCOVERY_STATE_KEYS.startedAt]: '',
        [DISCOVERY_STATE_KEYS.lastCompletedAt]: nowIso,
        [DISCOVERY_STATE_KEYS.seenGroups]: '[]',
        [DISCOVERY_STATE_KEYS.unseenOnce]: JSON.stringify(sweep.nextUnseenOnce),
        [DISCOVERY_STATE_KEYS.stuck]: '',
      });
      log(
        `Discovery complete: ${seenNames.size} active groups (${result.groupIdsCached} ids cached), ${sweep.clearedVariants} vanished variants cleared`,
      );
    }
  } finally {
    if (groupIdsDirty) {
      await saveGroupIds(groupIds).catch((error) => console.error(`[discovery] failed to save group ids: ${error}`));
    }
  }

  return result;
}

export function discoverySucceeded(result: DiscoveryResult): boolean {
  if (result.stoppedBy === 'error' || result.stoppedBy === 'empty_page') return false;
  return result.pagesFetched > 0 && (result.groupsSeen > 0 || result.completedDiscovery);
}

// ── Phase 2: Unified Skin Sync (listings + sales in 1 request/skin) ──

export interface MarketSyncResult {
  pagesFetched: number;
  itemsUpdated: number;
  listingsWritten: number;
  salesWritten: number;
  unlistedMarked: number;
  noData: number;
  currencySkipped: number;
  failures: number;
  rateLimited: boolean;
  retryAfterMs: number | null;
  caughtUp: boolean;
  lastError: string | null;
}

type SkipMap = Record<string, string>;

async function loadSkips(): Promise<SkipMap> {
  const stored = (await getJsonState<SkipMap>(SKIP_KEY)) ?? {};
  const cutoff = Date.now() - SKIP_MS;
  return Object.fromEntries(Object.entries(stored).filter(([, at]) => new Date(at).getTime() > cutoff));
}

// Derive Steam's FX rate when running from a non-US host: compare USD group
// minimums from `/market/actions?q=Search` with local-currency bucket minimums
// from the corresponding listing-group pages.
async function calibrateCurrency(log: (message: string) => void): Promise<boolean> {
  const names = await pickCalibrationItems(5);
  const pairs: FxPair[] = [];
  let currencyId: number | null = null;

  for (const name of names) {
    const [item, cachedGroupId] = await Promise.all([loadMarketItemByName(name), getGroupId(name)]);
    if (!item) continue;
    const target = cachedGroupId ?? pickGroupEntryVariant(item)?.marketHashName;
    if (!target) continue;

    const query = buildSearchQuery(item.weaponName, item.patternName);
    const search = await fetchSearchPage({ start: 0, count: 10, query, typeTags: TRACKED_TYPE_TAGS });
    const match = search.groups.find((entry) => entry.groupName === item.name);
    if (!match || match.minPriceCents <= 0) continue;

    const group = await fetchListingGroup(target);
    if (!group.hasMarketData || group.currencyId == null || group.currencyId === USD_CURRENCY_ID) continue;
    const positiveMinors = group.buckets.filter((b) => b.minPriceMinor > 0).map((b) => b.minPriceMinor);
    if (positiveMinors.length === 0) continue;

    currencyId = group.currencyId;
    pairs.push({ usdCents: match.minPriceCents, localMinor: Math.min(...positiveMinors) });

    const rate = deriveUsdRate(pairs);
    if (rate != null) {
      await storeUsdRate(currencyId, rate);
      log(`Currency ${currencyId}: calibrated USD rate ${rate.toFixed(5)} from ${pairs.length} skins`);
      return true;
    }
  }

  log(`Currency calibration did not converge (${pairs.length} pairs)`);
  return false;
}

export async function runMarketSync(
  options: {
    budgetMs?: number;
    maxFetches?: number;
    listingsStaleHours?: number;
    salesStaleHours?: number;
    log?: (message: string) => void;
  } = {},
): Promise<MarketSyncResult> {
  const {
    budgetMs = 240_000,
    maxFetches = Infinity,
    listingsStaleHours = 12,
    salesStaleHours = 24,
    log = () => {},
  } = options;
  const deadline = Date.now() + budgetMs;

  const result: MarketSyncResult = {
    pagesFetched: 0,
    itemsUpdated: 0,
    listingsWritten: 0,
    salesWritten: 0,
    unlistedMarked: 0,
    noData: 0,
    currencySkipped: 0,
    failures: 0,
    rateLimited: false,
    retryAfterMs: null,
    caughtUp: false,
    lastError: null,
  };

  const skips = await loadSkips();
  const groupUpdates: Record<string, string> = {};
  const groupRemovals = new Set<string>();
  const queue: MarketSyncCandidate[] = [];
  const seen = new Set<string>();
  let queueExhausted = false;
  let consecutiveFailures = 0;
  let calibrationAttempted = false;

  const nextCandidate = async (): Promise<MarketSyncCandidate | null> => {
    while (queue.length === 0 && !queueExhausted) {
      const candidates = await nextItemsForMarketSync({
        limit: QUEUE_BATCH,
        listingsStaleHours,
        salesStaleHours,
        exclude: [...Object.keys(skips), ...seen],
      });
      if (candidates.length < QUEUE_BATCH) queueExhausted = true;
      for (const candidate of candidates) {
        if (seen.has(candidate.name)) continue;
        seen.add(candidate.name);
        queue.push(candidate);
      }
    }
    return queue.shift() ?? null;
  };

  try {
    // Strictly serial: 1 request at a time, spaced by the adaptive Steam pacer.
    while (result.pagesFetched < maxFetches && Date.now() + SYNC_FETCH_RESERVE_MS <= deadline) {
      const candidate = await nextCandidate();
      if (!candidate) {
        result.caughtUp = queueExhausted;
        break;
      }
      const { name, groupId: cachedGroupId } = candidate;

      const item = await loadMarketItemByName(name);
      const target = cachedGroupId ?? (item ? pickGroupEntryVariant(item)?.marketHashName : null);
      if (!item || !target) {
        skips[name] = new Date().toISOString();
        continue;
      }

      try {
        const group = await fetchListingGroup(target);
        result.pagesFetched++;

        if (group.groupId && cachedGroupId !== group.groupId) {
          groupUpdates[name] = group.groupId;
          groupRemovals.delete(name);
        }

        let synced = await syncListingGroup(item, group, { convertAllListings: true });
        if (synced.status === 'currency_unknown' && !calibrationAttempted) {
          calibrationAttempted = true;
          if (await calibrateCurrency(log)) {
            synced = await syncListingGroup(item, group, { convertAllListings: true });
          }
        }

        result.unlistedMarked += synced.unlistedMarked.length;
        if (synced.status === 'ok') {
          result.itemsUpdated++;
          result.listingsWritten += synced.listingsWritten.length;
          result.salesWritten += synced.salesWritten.length;
          consecutiveFailures = 0;
          log(
            `${name}: ${synced.listingsWritten.length} prices, ${synced.salesWritten.length} sales` +
              `${synced.usdRate !== 1 ? ` (currency ${synced.currencyId} x${synced.usdRate?.toFixed(5)})` : ''}`,
          );
        } else {
          if (synced.status === 'no_data') {
            result.noData++;
            if (cachedGroupId) {
              delete groupUpdates[name];
              groupRemovals.add(name);
            }
          } else {
            result.currencySkipped++;
          }
          skips[name] = new Date().toISOString();
          log(`${name}: skipped (${synced.status})`);
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        result.lastError = `${name}: ${message}`;
        if (error instanceof SteamRateLimitError) {
          result.rateLimited = true;
          result.retryAfterMs = error.retryAfterMs;
          log('Rate limited by Steam; stopping this slice.');
          break;
        }
        if (error instanceof SteamHttpError && error.status === 404 && cachedGroupId) {
          delete groupUpdates[name];
          groupRemovals.add(name);
        }
        result.failures++;
        skips[name] = new Date().toISOString();
        log(`${name}: failed (${message})`);
        if (++consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) break;
      }
    }
  } finally {
    await setState(SKIP_KEY, JSON.stringify(skips)).catch((error) =>
      console.error(`[market-sync] failed to save skips: ${error}`),
    );
    if (Object.keys(groupUpdates).length > 0 || groupRemovals.size > 0) {
      await patchGroupIds(groupUpdates, [...groupRemovals]).catch((error) =>
        console.error(`[market-sync] failed to save group ids: ${error}`),
      );
    }
  }

  return result;
}

export function marketSyncSucceeded(result: MarketSyncResult): boolean {
  if (result.itemsUpdated > 0) return true;
  return result.caughtUp && result.failures === 0 && result.currencySkipped === 0;
}

export function marketSyncError(result: MarketSyncResult): string | null {
  if (marketSyncSucceeded(result)) return null;
  if (result.rateLimited) return 'Rate limited by Steam before any skin could be synced';
  if (result.lastError) return result.lastError;
  if (result.currencySkipped > 0) return 'Pages were not in USD and no reliable conversion rate was available';
  if (result.noData > 0) return 'Steam returned pages without market data';
  return 'No skins could be synced';
}
