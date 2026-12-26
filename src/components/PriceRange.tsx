import { monthlySales, priceRange } from '@/lib/explore';
import { formatPrice } from '@/lib/format';
import type { Item } from '@/lib/tradeup/catalog';

// What a skin costs from its cheapest wear to its dearest, for a tile.
export default function PriceRange({ item }: { item: Item }) {
  const range = priceRange(item);
  const sold = monthlySales(item);
  return (
    <>
      <span className="block text-base font-medium text-white">
        {!range ? 'None listed' : range[0] === range[1] ? formatPrice(range[0]) : `${formatPrice(range[0])} to ${formatPrice(range[1])}`}
      </span>
      {sold != null && <span className="block text-zinc-400">{sold.toLocaleString('en-US')} sold a month</span>}
    </>
  );
}
