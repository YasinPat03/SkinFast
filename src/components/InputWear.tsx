import { formatFloatRange } from '@/lib/format';
import type { TradeupLeaderboardInput } from '@/lib/tradeup/types';

// The wear to buy, and the floats it has to have if not every copy will do.
export default function InputWear({ input, anyFloat }: { input: TradeupLeaderboardInput; anyFloat: boolean }) {
  return (
    <>
      {input.is_souvenir && <span className="text-yellow-300">Souvenir </span>}
      {input.wear_name}
      {!anyFloat && <span className="text-amber-200">, <span className="whitespace-nowrap">float {formatFloatRange(input.required_float_range)}</span></span>}
    </>
  );
}
