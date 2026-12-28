import { monthlySales, priceRange } from '@/lib/explore';
import Price from '@/components/Price';
import type { Item } from '@/lib/tradeup/catalog';

// What a skin costs from its cheapest wear to its dearest, for a tile.
export default function PriceRange({ item }: { item: Item }) {
  const range = priceRange(item);
  const sold = monthlySales(item);
  return (
    <>
      <span className="block text-base font-medium text-white">
        {!range ? 'None listed' : range[0] === range[1] ? <Price cents={range[0]} /> : <><Price cents={range[0]} /> to <Price cents={range[1]} /></>}
      </span>
      {sold != null && <span className="block text-zinc-400">{sold.toLocaleString('en-US')} sold a month</span>}
    </>
  );
}
