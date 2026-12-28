// Daily exchange rates for showing prices in other currencies, from Frankfurter
// (central bank rates, no key). Steam's own rates would cost requests the price
// sync needs, see steam-guard.ts.

import { unstable_cache } from 'next/cache';
import { CURRENCIES, USD } from '../currency';

const CACHE_SEC = 12 * 60 * 60;
const TIMEOUT_MS = 5000;

const QUOTES = Object.keys(CURRENCIES).filter((code) => code !== USD.code);
const SOURCE = `https://api.frankfurter.dev/v2/rates?base=USD&quotes=${QUOTES.join(',')}`;

// Keeps the currencies we offer and drops anything that isn't a usable rate.
export function readRates(body: unknown): Record<string, number> {
  const rates: Record<string, number> = {};
  for (const { base, quote, rate } of Array.isArray(body) ? body : []) {
    if (base === USD.code && QUOTES.includes(quote) && Number.isFinite(rate) && rate > 0) rates[quote] = rate;
  }
  if (Object.keys(rates).length === 0) throw new Error('No exchange rates in the answer');
  return rates;
}

// A failed request throws, so it is never cached and the last rates stay in use.
export const getExchangeRates = unstable_cache(
  async () => {
    const res = await fetch(SOURCE, { cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) throw new Error(`Exchange rates answered ${res.status}`);
    return readRates(await res.json());
  },
  ['exchange-rates'],
  { revalidate: CACHE_SEC },
);
