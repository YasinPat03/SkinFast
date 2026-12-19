// On-demand refresh of one skin (manual user click on `/skin/[id]`).
//
// Uses ONE direct Steam listing-group request (`/market/listings/730/<groupId>`
// when cached, otherwise the skin's listed variant) to refresh BOTH every
// wear's lowest active listing price AND every wear's last-5-sold average.
// Only falls back to `/market/actions?q=Search` when neither a cached group id
// nor a known listed variant exists.

import { SteamRateLimitError } from '../steam/http';
import { fetchListingGroup } from '../steam/listing-page';
import { TRACKED_TYPE_TAGS, buildSearchQuery, fetchSearchPage } from '../steam/search';
import { invalidateCatalog } from '../tradeup/catalog-db';
import { getGroupId, setGroupId } from './group-cache';
import { syncListingGroup } from './group-sync';
import { loadMarketItem, pickGroupEntryVariant } from './store';

export type SkinRefreshStatus = 'ok' | 'no_results' | 'rate_limited' | 'error' | 'not_found';

export interface SkinRefreshResult {
  status: SkinRefreshStatus;
  query: string;
  // Market names of this skin's variants.
  requested: string[];
  // Names whose listing price was written.
  updated: string[];
  // Requested names confirmed to have no active listing right now.
  missing: string[];
  // Names whose sale history was written.
  last_sold_updated: string[];
  // True when the listing group returned authoritative per-wear data.
  complete: boolean;
  // Anything that did not go as planned, in plain words.
  notes: string[];
  // Steam answered at least one request with HTTP 429.
  rate_limited: boolean;
  retry_after_ms?: number | null;
}

export async function refreshSkin(skinId: string): Promise<SkinRefreshResult> {
  const result: SkinRefreshResult = {
    status: 'ok',
    query: '',
    requested: [],
    updated: [],
    missing: [],
    last_sold_updated: [],
    complete: false,
    notes: [],
    rate_limited: false,
    retry_after_ms: null,
  };

  const item = await loadMarketItem(skinId);
  if (!item) return { ...result, status: 'not_found' };

  result.requested = item.variants.map((variant) => variant.marketHashName);
  result.query = buildSearchQuery(item.weaponName, item.patternName);

  const cachedGroupId = await getGroupId(item.name);
  let target: string | null = cachedGroupId ?? pickGroupEntryVariant(item)?.marketHashName ?? null;

  // Only hit Steam search if we have neither a cached group id nor any known
  // listed variant to enter the group through.
  if (!target) {
    try {
      const search = await fetchSearchPage({ start: 0, count: 10, query: result.query, typeTags: TRACKED_TYPE_TAGS });
      const match = search.groups.find((entry) => entry.groupName === item.name);
      target = match?.groupId ?? match?.sampleHashName ?? null;
    } catch (error) {
      if (error instanceof SteamRateLimitError) {
        result.status = 'rate_limited';
        result.rate_limited = true;
        result.retry_after_ms = error.retryAfterMs;
        result.notes.push('Steam rate-limited the skin lookup.');
        return result;
      }
      result.status = 'error';
      result.notes.push(`Skin lookup failed: ${error instanceof Error ? error.message : String(error)}`);
      return result;
    }
  }

  if (!target) {
    result.status = 'no_results';
    result.notes.push('No active Steam listings found for this skin right now.');
    return result;
  }

  try {
    const group = await fetchListingGroup(target);
    if (group.groupId && group.groupId !== cachedGroupId) await setGroupId(item.name, group.groupId);

    const synced = await syncListingGroup(item, group, { convertAllListings: true });
    result.updated = synced.listingsWritten;
    result.last_sold_updated = synced.salesWritten;
    result.missing = synced.unlistedMarked.filter((name) => result.requested.includes(name));
    result.complete = group.buckets.length > 0;

    if (synced.status === 'no_data') {
      result.status = 'no_results';
      result.notes.push('Steam returned no active listing data for this skin.');
    } else if (synced.status === 'currency_unknown') {
      result.status = 'error';
      result.notes.push('Prices were in a non-USD currency without a calibrated conversion rate; nothing was stored.');
    }
  } catch (error) {
    if (error instanceof SteamRateLimitError) {
      result.status = 'rate_limited';
      result.rate_limited = true;
      result.retry_after_ms = error.retryAfterMs;
      result.notes.push('Steam rate-limited this price refresh.');
    } else {
      result.status = 'error';
      result.notes.push(`Refresh failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  const wroteSomething = result.updated.length > 0 || result.missing.length > 0 || result.last_sold_updated.length > 0;
  if (result.status === 'ok' && !wroteSomething) result.status = 'no_results';
  if (wroteSomething) invalidateCatalog();
  return result;
}
