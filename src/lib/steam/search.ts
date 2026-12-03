// Steam Community Market search (`/market/actions?q=Search`): replaces the
// retired `/market/search/render/` route (which began returning HTTP 404 after
// Valve's November 23, 2026 Community Market rebuild).
//
// Verified behaviour (2026-12):
//  - Requires header `x-valve-request-type: queryAction`.
//  - Honours `count=100` (10x larger than the old 10-item `search/render` cap).
//  - Always groups CS2 weapon/knife/glove skins by bucket group (`grouping: 1`):
//    `total_count` is ~1,960 groups, so the entire active CS2 catalog fits in
//    ~20 requests.
//  - Because results are grouped across wears, `strMinSellSubtotal` is only the
//    cheapest listing of the whole skin group (not per-wear). Use this endpoint
//    to discover every active skin's `market_bucket_group_id` (`G...`) and
//    detect vanished skins; fetch per-wear listing prices and sale histories
//    from `/market/listings/730/<groupId>`.

import { SteamFormatError, steamText } from './http';

const ACTIONS_URL = 'https://steamcommunity.com/market/actions';

export const SEARCH_PAGE_SIZE = 100;

export const TRACKED_TYPE_TAGS = [
  'CSGO_Type_Pistol',
  'CSGO_Type_SMG',
  'CSGO_Type_Rifle',
  'CSGO_Type_SniperRifle',
  'CSGO_Type_Shotgun',
  'CSGO_Type_Machinegun',
  'CSGO_Type_Equipment',
  'CSGO_Type_Knife',
  'Type_Hands',
] as const;

export interface SearchGroup {
  // Skin name shared by every wear / StatTrak / Souvenir variant in the group
  // (matches `skins.name`, e.g. "AK-47 | Redline" or "★ Stiletto Knife").
  groupName: string;
  // Steam bucket group id (`G1807209A023004`), used to load the listing page
  // directly without a 302 redirect.
  groupId: string | null;
  // One representative listed variant hash name returned by Steam.
  sampleHashName: string;
  // Cheapest active listing across ALL wears in this group, in USD cents.
  minPriceCents: number;
  // Total active listings across all wears in this group.
  sellOrders: number;
}

export interface SearchPage {
  start: number;
  totalCount: number;
  // How many results Steam returned on this page; pagination advances by this.
  resultCount: number;
  grouping: number;
  groups: SearchGroup[];
}

// "★ Karambit | Doppler" -> "Karambit Doppler"; unpainted "★ Navaja Knife" -> "Navaja Knife".
export function buildSearchQuery(weaponName: string, patternName: string | null | undefined): string {
  return [weaponName, patternName]
    .filter((part): part is string => !!part && part.trim() !== '')
    .join(' ')
    .replace(/[|★™]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// "$1,629.61" or "$12.33 USD". Anything else means Steam answered in another
// currency, and the numbers must not be stored as US cents.
const USD_TEXT = /^\$\s?([\d,]+)(?:\.(\d{2}))?(?:\s?USD)?$/;
const GROUP_ID_RE = /^G[0-9A-F]+$/i;

export function parseUsdPriceCents(priceText: string): number {
  const match = USD_TEXT.exec(priceText.trim());
  if (!match) {
    throw new SteamFormatError(`Search prices are not in USD (got "${priceText}")`);
  }
  const dollars = Number.parseInt(match[1].replace(/,/g, ''), 10);
  const cents = match[2] ? Number.parseInt(match[2], 10) : 0;
  return dollars * 100 + cents;
}

function asObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

export function parseSearchResponse(body: unknown): SearchPage {
  const root = asObject(body);
  if (!root) throw new SteamFormatError('Search response is not an object');

  // `/market/actions` wraps the payload in `{ data: { ... } }`.
  const data = 'data' in root ? asObject(root.data) : root;
  if (!data) throw new SteamFormatError('Search response has missing data payload');

  if (typeof data.total_count !== 'number' || !Array.isArray(data.results)) {
    throw new SteamFormatError('Search response is missing total_count or results');
  }

  const groups: SearchGroup[] = [];
  for (const rawEntry of data.results) {
    const raw = asObject(rawEntry);
    if (!raw) throw new SteamFormatError('Search result entry is not an object');

    const sampleHashName = raw.strHash;
    const priceText = raw.strMinSellSubtotal;
    if (typeof sampleHashName !== 'string' || typeof priceText !== 'string') {
      throw new SteamFormatError('Search result is missing strHash or strMinSellSubtotal');
    }
    if (typeof raw.eCurrency === 'number' && raw.eCurrency !== 1) {
      throw new SteamFormatError(`Search result currency is not USD (eCurrency=${raw.eCurrency})`);
    }

    const minPriceCents = parseUsdPriceCents(priceText);
    if (minPriceCents <= 0) continue;

    const desc = asObject(raw.asset_description);
    const rawGroupId = typeof desc?.market_bucket_group_id === 'string' ? desc.market_bucket_group_id : null;
    const groupId = rawGroupId && GROUP_ID_RE.test(rawGroupId) ? rawGroupId : null;
    const groupName =
      typeof desc?.market_bucket_group_name === 'string' && desc.market_bucket_group_name.trim() !== ''
        ? desc.market_bucket_group_name
        : sampleHashName;

    groups.push({
      groupName,
      groupId,
      sampleHashName,
      minPriceCents,
      sellOrders: typeof raw.cSellOrders === 'number' ? raw.cSellOrders : 0,
    });
  }

  return {
    start: typeof data.start === 'number' ? data.start : 0,
    totalCount: data.total_count,
    resultCount: data.results.length,
    grouping: typeof data.grouping === 'number' ? data.grouping : 1,
    groups,
  };
}

export interface SearchRequest {
  start: number;
  count?: number;
  query?: string;
  typeTags?: readonly string[];
}

export function searchUrl({ start, count = SEARCH_PAGE_SIZE, query, typeTags }: SearchRequest): string {
  const filters: Record<string, string[]> = {};
  if (typeTags && typeTags.length > 0) {
    filters.Type = [...typeTags];
  }

  const payload: Record<string, unknown> = {
    appid: 730,
    filters,
    price: { eCurrency: 1 },
    accessoryFilters: {},
    start,
    count,
    sort: 1, // sort by name
    direction: 1, // ascending
  };
  if (query) payload.strQuery = query;

  const params = new URLSearchParams({
    q: 'Search',
    qp: JSON.stringify([payload]),
  });
  return `${ACTIONS_URL}?${params}`;
}

export async function fetchSearchPage(request: SearchRequest): Promise<SearchPage> {
  const { text } = await steamText(searchUrl(request), {
    accept: 'json',
    timeoutMs: 25_000,
    headers: { 'x-valve-request-type': 'queryAction' },
  });
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new SteamFormatError('Search response is not JSON');
  }
  return parseSearchResponse(body);
}
