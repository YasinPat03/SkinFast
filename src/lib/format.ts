// Display formatting shared by every page, so a figure reads the same wherever it appears.

import { type Currency, USD, hasDecimals } from './currency';

// "short" leaves out .00, for round amounts in a sentence. "whole" rounds to whole units.
export type PriceStyle = 'exact' | 'short' | 'whole';

const formatters = new Map<string, Intl.NumberFormat>();

function moneyFormat(currency: Currency, style: PriceStyle): Intl.NumberFormat {
  const isWhole = style === 'whole' || !hasDecimals(currency);
  const key = `${currency.code}:${style}:${isWhole}`;
  let format = formatters.get(key);
  if (!format) {
    const build = (currencyDisplay: 'symbol' | 'narrowSymbol') => new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency.code,
      currencyDisplay,
      ...(isWhole ? { minimumFractionDigits: 0, maximumFractionDigits: 0 } : {}),
      ...(style === 'short' ? { trailingZeroDisplay: 'stripIfInteger' as const } : {}),
    });
    // "z\u0142" is shorter than "PLN", but "$", "\u00a5" and "kr" belong to several currencies.
    const narrow = build('narrowSymbol');
    format = ['$', '\u00a5', 'kr'].includes(symbolIn(narrow)) ? build('symbol') : narrow;
    formatters.set(key, format);
  }
  return format;
}

const symbolIn = (format: Intl.NumberFormat) => format.formatToParts(0).find(({ type }) => type === 'currency')?.value ?? '';

export function currencySymbol(currency: Currency): string {
  return symbolIn(moneyFormat(currency, 'exact'));
}

// A true minus sign is as wide as the plus and sits at the height of the digits.
const withTrueMinus = (text: string) => text.replace('-', '\u2212');

// Text only: page descriptions and labels. On the page, use Price, which knows the
// visitor's currency.
export function formatPrice(cents: number | null, currency: Currency = USD, style: PriceStyle = 'exact'): string {
  if (cents == null) return '\u2013';
  return withTrueMinus(moneyFormat(currency, style).format((cents / 100) * currency.rate));
}

export function formatSignedPrice(cents: number, currency: Currency = USD): string {
  return `${cents > 0 ? '+' : ''}${formatPrice(cents, currency)}`;
}

export function formatSignedPercent(percent: number): string {
  const digits = Math.abs(percent) >= 100 ? 0 : 1;
  const text = percent.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return `${percent > 0 ? '+' : ''}${withTrueMinus(text)}%`;
}

export function formatChance(share: number): string {
  // Certainties need no decimals; everything between keeps one so columns line up.
  if (share <= 0 || share >= 0.9995) return share <= 0 ? '0%' : '100%';
  return `${(share * 100).toFixed(1)}%`;
}

// A part of something that can also be more than all of it, like money back.
export function formatShare(share: number): string {
  return share < 1 ? formatChance(share) : `${Math.round(share * 100).toLocaleString('en-US')}%`;
}

export function formatFloatRange(range: [number, number], digits = 3): string {
  return `${range[0].toFixed(digits)}\u2013${range[1].toFixed(digits)}`;
}

export function pluralize(count: number, noun: string): string {
  return `${count.toLocaleString('en-US')} ${noun}${count === 1 ? '' : 's'}`;
}

export function steamListingUrl(marketHashName: string): string {
  return `https://steamcommunity.com/market/listings/730/${encodeURIComponent(marketHashName)}`;
}
