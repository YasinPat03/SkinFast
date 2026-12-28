import { type NextRequest, NextResponse } from 'next/server';
import { type CurrencyAnswer, currencyOfCountry } from '@/lib/currency';
import { getExchangeRates } from '@/lib/market/exchange-rates';

// Differs by country, so it is never shared. Browsers keep the answer for half a day.
const HEADERS = { 'Cache-Control': 'private, no-store' };

export async function GET(request: NextRequest) {
  try {
    const answer: CurrencyAnswer = {
      // Set by Vercel from the visitor's address. Missing anywhere else.
      local: currencyOfCountry(request.headers.get('x-vercel-ip-country')),
      rates: await getExchangeRates(),
    };
    return NextResponse.json(answer, { headers: HEADERS });
  } catch (error) {
    console.error('[currency] exchange rates unavailable', error);
    return NextResponse.json({ error: 'Exchange rates are unavailable' }, { status: 503, headers: HEADERS });
  }
}
