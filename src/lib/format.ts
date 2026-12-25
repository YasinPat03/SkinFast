// Display formatting shared by every page, so a figure reads the same wherever it appears.

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

// A true minus sign is as wide as the plus and sits at the height of the digits.
const withTrueMinus = (text: string) => text.replace('-', '\u2212');

export function formatPrice(cents: number | null): string {
  if (cents == null) return '\u2013';
  return withTrueMinus(usd.format(cents / 100));
}

export function formatSignedPrice(cents: number): string {
  return `${cents > 0 ? '+' : ''}${formatPrice(cents)}`;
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
