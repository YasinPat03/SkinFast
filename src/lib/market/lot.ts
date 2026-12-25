// What it costs to buy several copies of the same item.
//
// Every copy on the market is its own listing, so the tenth one costs more than
// the first. Multiplying the lowest price by ten is only right for items sold
// by the hundred; for the rest it understates the bill by 5-50%.

// Copies kept per item: the largest contract takes ten.
export const LADDER_UNITS = 10;

export interface LotCost {
  cents: number;
  // True when the price of every copy comes from Steam's order book. False when
  // the book has not been read and all copies are assumed to cost the lowest price.
  checked: boolean;
}

// The price of each copy, cheapest first. `asks` was read at some earlier time
// than `listingCents`; when they disagree about the cheapest copy, the newer
// figure wins: anything below it has been sold, and a lower one is a new listing.
export function unitPrices(listingCents: number, asks: number[]): number[] {
  if (asks.length === 0) return [listingCents];
  if (listingCents < asks[0]) return [listingCents, ...asks].slice(0, LADDER_UNITS);
  return asks.map((ask) => Math.max(ask, listingCents));
}

// Null when fewer than `quantity` copies are for sale.
export function lotCost(listingCents: number, asks: number[] | null, quantity: number): LotCost | null {
  if (!asks) return { cents: listingCents * quantity, checked: false };
  const units = unitPrices(listingCents, asks);
  if (units.length < quantity) return null;
  let cents = 0;
  for (let i = 0; i < quantity; i++) cents += units[i];
  return { cents, checked: true };
}
