// What a sale on the Steam Community Market leaves the seller.
//
// The buyer's price is the seller's amount plus two fees, each rounded down to
// the cent and never less than one cent: 5% to Steam and 10% to the game. The
// percentages apply to the seller's amount, not to the price, so a $100 sale
// leaves $86.97 rather than $85, and a 3 cent sale leaves 1 cent.
//
// Mirrors GetItemPriceFromTotal in Steam's own economy_common.js (read
// 2026-12-25), so figures match what Steam's sell dialog shows.

const STEAM_FEE_DIVISOR = 20; // 5%
const GAME_FEE_DIVISOR = 10; // 10%

// Nothing can be sold for less: one cent for the seller and one for each fee.
export const MIN_SALE_CENTS = 3;

const fee = (sellerCents: number, divisor: number) => Math.max(1, Math.floor(sellerCents / divisor));

// The price a buyer pays when the seller asks to receive this much.
export function buyerPays(sellerCents: number): number {
  return sellerCents + fee(sellerCents, STEAM_FEE_DIVISOR) + fee(sellerCents, GAME_FEE_DIVISOR);
}

// The most a seller can receive from an item sold at this price.
export function sellerReceives(priceCents: number): number {
  const price = Math.floor(priceCents);
  if (!(price >= MIN_SALE_CENTS)) return 0;
  let net = Math.min(Math.floor(price / 1.15), price - 2);
  while (buyerPays(net) > price) net--;
  while (buyerPays(net + 1) <= price) net++;
  return net;
}
