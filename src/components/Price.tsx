'use client';

import { useCurrency } from '@/lib/currency-store';
import { type PriceStyle, formatPrice, formatSignedPrice } from '@/lib/format';

// An amount of money, in the currency the visitor reads. Takes US cents.
export default function Price({ cents, signed = false, as }: { cents: number | null; signed?: boolean; as?: PriceStyle }) {
  const currency = useCurrency();
  if (cents == null) return formatPrice(null);
  return <span data-price={currency.code}>{signed ? formatSignedPrice(cents, currency) : formatPrice(cents, currency, as)}</span>;
}

// Goes next to prices people compare with Steam's own page.
export function ConversionNote() {
  const { code } = useCurrency();
  if (code === 'USD') return null;
  return <p className="mt-bound">Converted from US dollars at today’s exchange rate. The price on Steam can differ a little.</p>;
}
