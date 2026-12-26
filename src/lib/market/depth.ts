// Reads Steam's order books for the listings where depth decides the answer:
// the inputs of the contracts at the top of the leaderboard, and case prices.
//
// A book costs one request and Steam allows about one every 15 seconds, so all
// 16,000 listed variants are out of reach. They are not needed. Assuming every
// copy costs the lowest price can only flatter a contract, so the best contracts
// by assumed cost include every one that is really good. Reading those books
// from the top down pushes the flattered ones out and brings the next ones up,
// until everything on the first page has been checked.

import { SteamHttpError, SteamRateLimitError } from '../steam/http';
import { USD_CURRENCY_ID } from '../steam/listing-page';
import { fetchOrderbook } from '../steam/orderbook';
import type { Catalog } from '../tradeup/catalog';
import { getCatalog } from '../tradeup/catalog-db';
import { isOpenableCase } from '../tradeup/cases';
import { buildLeaderboard, filterLeaderboard } from '../tradeup/leaderboard';
import type { TradeupLeaderboardEntry } from '../tradeup/types';
import { getStoredUsdRate } from './fx-store';
import { freshOrderBooks, saveOrderBooks } from './insight-store';

// A mix needs a book for each of its skins. At two requests every five minutes,
// going through all of them takes most of this time.
const CONTRACT_BOOK_MAX_AGE_HOURS = 8;
const CASE_BOOK_MAX_AGE_HOURS = 20;
// How far down each ranking to look.
const TOP_CONTRACTS = 40;
const REQUEST_RESERVE_MS = 40_000;

export interface DepthResult {
  requests: number;
  checked: string[];
  // Books still waiting after this run.
  waiting: number;
  rateLimited: boolean;
  retryAfterMs: number | null;
  error: string | null;
}

// Listings worth reading, most important first.
export function depthCandidates(entries: TradeupLeaderboardEntry[]): string[] {
  const rankings = (['ev', 'roi', 'chance'] as const).flatMap((sort) =>
    (['wear', 'specific'] as const).map((floatMode) =>
      filterLeaderboard(entries, { sort, floatMode, limit: TOP_CONTRACTS }).entries),
  );
  const names = new Set<string>();
  for (let rank = 0; rank < TOP_CONTRACTS; rank++) {
    for (const ranking of rankings) {
      const entry = ranking[rank];
      if (entry && entry.ev_cents > 0) for (const input of entry.inputs) names.add(input.market_hash_name);
    }
  }
  return [...names];
}

function openableCaseNames(catalog: Catalog): string[] {
  return [...catalog.cases.values()].filter(isOpenableCase).map((box) => box.name);
}

export async function runDepthCheck({ maxRequests, budgetMs, log = () => {} }: {
  maxRequests: number;
  budgetMs: number;
  log?: (message: string) => void;
}): Promise<DepthResult> {
  const result: DepthResult = { requests: 0, checked: [], waiting: 0, rateLimited: false, retryAfterMs: null, error: null };
  const deadline = Date.now() + budgetMs;
  if (maxRequests <= 0) return result;

  const catalog = await getCatalog();
  const inputs = depthCandidates(buildLeaderboard(catalog));
  const cases = openableCaseNames(catalog);
  const [freshInputs, freshCases] = await Promise.all([
    freshOrderBooks(inputs, CONTRACT_BOOK_MAX_AGE_HOURS),
    freshOrderBooks(cases, CASE_BOOK_MAX_AGE_HOURS),
  ]);
  // Null means there is no table to write to yet; do not spend requests on it.
  if (!freshInputs || !freshCases) return result;

  const waitingInputs = inputs.filter((name) => !freshInputs.has(name));
  const waitingCases = cases.filter((name) => !freshCases.has(name));
  // Alternate, so a long list of contracts never starves the case prices.
  const queue: string[] = [];
  for (let i = 0; i < Math.max(waitingInputs.length, waitingCases.length); i++) {
    if (waitingInputs[i]) queue.push(waitingInputs[i]);
    if (waitingCases[i]) queue.push(waitingCases[i]);
  }

  for (const name of queue) {
    if (result.requests >= maxRequests || Date.now() + REQUEST_RESERVE_MS > deadline) break;
    try {
      result.requests++;
      const book = await fetchOrderbook(name);
      const rate = book.currencyId === USD_CURRENCY_ID ? 1 : (await getStoredUsdRate(book.currencyId))?.rate;
      if (rate == null) {
        result.error = `No exchange rate for Steam currency ${book.currencyId}`;
        break;
      }
      const asks = book.askUnits.map((minor) => Math.max(1, Math.round(minor * rate)));
      await saveOrderBooks([{ marketHashName: name, asks, listings: book.sellOrders }]);
      result.checked.push(name);
      log(`${name}: ${asks.length} of ${book.sellOrders} copies read`);
    } catch (error) {
      if (error instanceof SteamRateLimitError) {
        result.rateLimited = true;
        result.retryAfterMs = error.retryAfterMs;
        break;
      }
      result.error = `${name}: ${error instanceof Error ? error.message : String(error)}`;
      log(result.error);
      if (!(error instanceof SteamHttpError)) break; // Steam changed something
    }
  }
  result.waiting = queue.length - result.checked.length;
  return result;
}
