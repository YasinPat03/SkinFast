import Link from 'next/link';
import { ArrowRight } from '@keyline-icons/react/sharp/icons/arrow-right';
import SkinImage from '@/components/SkinImage';
import { formatChance, formatPrice, formatSignedPrice } from '@/lib/format';
import { contractHref } from '@/lib/tradeup/build-url';
import type { TradeupLeaderboardEntry } from '@/lib/tradeup/types';

// A short list of contracts, each opening in the builder.
export default function ContractList({ entries }: { entries: TradeupLeaderboardEntry[] }) {
  return (
    <ul className="divide-y divide-white/10 border-t border-white/10">
      {entries.map((entry) => (
        <li key={entry.id}>
          <Link href={contractHref(entry)} prefetch={false} className="flex items-center gap-sibling px-panel py-item text-sm text-zinc-300 tabular-nums hover:bg-white/5 focus-visible:-outline-offset-2">
            <SkinImage src={entry.input.image_url} width={64} height={48} />
            <span className="min-w-0 flex-1">
              <span className="block text-base font-medium text-white"><span className="text-zinc-400">{entry.num_inputs}×</span> {entry.input.skin_name}</span>
              <span className="block">{entry.input.is_souvenir && 'Souvenir '}{entry.input.wear_name}, {entry.cost_checked ? '' : 'about '}{formatPrice(entry.total_cost_cents)}</span>
            </span>
            <span className="text-right">
              <span className={`block text-base font-semibold ${entry.ev_cents >= 0 ? 'text-green-400' : 'text-red-400'}`}>{formatSignedPrice(entry.ev_cents)}</span>
              <span className="block">{formatChance(entry.profit_chance)} profit</span>
            </span>
            <ArrowRight className="size-5 shrink-0 text-zinc-400" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
