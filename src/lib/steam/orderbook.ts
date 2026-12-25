// Steam's lightweight orderbook endpoint (`/market/orderbook?q=Load`): returns
// the lowest sell order, highest buy order, and active listing count for one
// `market_hash_name` in ~12 KB of JSON. Prices are in the caller's currency.

import { LADDER_UNITS } from '../market/lot';
import { SteamFormatError, steamText } from './http';

const ORDERBOOK_URL = 'https://steamcommunity.com/market/orderbook';

export interface MarketOrderbook {
  currencyId: number;
  minSellMinor: number;
  maxBuyMinor: number;
  sellOrders: number;
  buyOrders: number;
  // Price of each copy for sale, cheapest first, up to LADDER_UNITS of them.
  askUnits: number[];
}

export function orderbookUrl(marketHashName: string): string {
  const params = new URLSearchParams({
    q: 'Load',
    qp: JSON.stringify([730, marketHashName]),
  });
  return `${ORDERBOOK_URL}?${params}`;
}

function asObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

// Steam packs the book as [price, copies, price, copies, ...], best price first.
function expandUnits(compact: unknown): number[] {
  if (!Array.isArray(compact)) return [];
  const units: number[] = [];
  for (let i = 0; i + 1 < compact.length && units.length < LADDER_UNITS; i += 2) {
    const [price, copies] = [compact[i], compact[i + 1]];
    if (typeof price !== 'number' || typeof copies !== 'number' || !(price > 0)) {
      throw new SteamFormatError('Orderbook sell orders have an unexpected shape');
    }
    for (let n = 0; n < copies && units.length < LADDER_UNITS; n++) units.push(price);
  }
  return units;
}

// Read one order book. The same object is embedded in the listing page.
export function parseOrderbookData(data: Record<string, unknown>): MarketOrderbook {
  return {
    currencyId: data.eCurrency as number,
    minSellMinor: typeof data.amtMinSellOrder === 'number' ? data.amtMinSellOrder : 0,
    maxBuyMinor: typeof data.amtMaxBuyOrder === 'number' ? data.amtMaxBuyOrder : 0,
    sellOrders: typeof data.cSellOrders === 'number' ? data.cSellOrders : 0,
    buyOrders: typeof data.cBuyOrders === 'number' ? data.cBuyOrders : 0,
    askUnits: expandUnits(data.rgCompactSellOrders),
  };
}

export function parseOrderbookResponse(body: unknown): MarketOrderbook {
  const root = asObject(body);
  const outer = asObject(root?.data);
  if (!outer || outer.success !== true) {
    throw new SteamFormatError('Orderbook response has success!=true');
  }
  const data = asObject(outer.data);
  if (!data || typeof data.eCurrency !== 'number') {
    throw new SteamFormatError('Orderbook response is missing eCurrency');
  }
  return parseOrderbookData(data);
}

export async function fetchOrderbook(marketHashName: string): Promise<MarketOrderbook> {
  const { text } = await steamText(orderbookUrl(marketHashName), {
    accept: 'json',
    timeoutMs: 20_000,
    headers: { 'x-valve-request-type': 'queryAction' },
  });
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new SteamFormatError('Orderbook response is not JSON');
  }
  return parseOrderbookResponse(body);
}
