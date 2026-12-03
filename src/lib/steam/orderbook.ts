// Steam's lightweight orderbook endpoint (`/market/orderbook?q=Load`): returns
// the lowest sell order, highest buy order, and active listing count for one
// `market_hash_name` in ~12 KB of JSON. Prices are in the caller's currency.

import { SteamFormatError, steamText } from './http';

const ORDERBOOK_URL = 'https://steamcommunity.com/market/orderbook';

export interface MarketOrderbook {
  currencyId: number;
  minSellMinor: number;
  maxBuyMinor: number;
  sellOrders: number;
  buyOrders: number;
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
  return {
    currencyId: data.eCurrency,
    minSellMinor: typeof data.amtMinSellOrder === 'number' ? data.amtMinSellOrder : 0,
    maxBuyMinor: typeof data.amtMaxBuyOrder === 'number' ? data.amtMaxBuyOrder : 0,
    sellOrders: typeof data.cSellOrders === 'number' ? data.cSellOrders : 0,
    buyOrders: typeof data.cBuyOrders === 'number' ? data.cBuyOrders : 0,
  };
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
