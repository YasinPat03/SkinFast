import Link from 'next/link';
import { ArrowRight } from '@keyline-icons/react/sharp/icons/arrow-right';
import Price from '@/components/Price';
import SkinImage from '@/components/SkinImage';
import { formatChance } from '@/lib/format';
import { contractHref } from '@/lib/tradeup/build-url';
import { contractMakeup, contractName } from '@/lib/tradeup/describe';
import type { TradeupLeaderboardEntry } from '@/lib/tradeup/types';

// A short list of contracts, each opening in the builder.
export default function ContractList({ entries }: { entries: TradeupLeaderboardEntry[] }) {
  return (
    <ul className="divide-y divide-white/10 border-t border-white/10">
      {entries.map((entry) => <ContractItem key={entry.id} entry={entry} />)}
    </ul>
  );
}

function ContractItem({ entry }: { entry: TradeupLeaderboardEntry }) {
  const { quantity, name, rest } = contractName(entry);
  return (
    <li>
      <Link href={contractHref(entry)} prefetch={false} className="flex items-center gap-sibling px-panel py-item text-sm text-zinc-300 tabular-nums hover:bg-white/5 focus-visible:-outline-offset-2">
        <SkinImage src={entry.inputs[0].image_url} width={64} height={48} />
        <span className="min-w-0 flex-1">
          <span className="block text-base font-medium text-white"><span className="text-zinc-400">{quantity}×</span> {name}{rest && ` + ${rest}`}</span>
          <span className="block">{contractMakeup(entry)}, {entry.cost_checked ? '' : 'about '}<Price cents={entry.total_cost_cents} /></span>
        </span>
        <span className="text-right">
          <span className={`block text-base font-semibold ${entry.ev_cents >= 0 ? 'text-green-400' : 'text-red-400'}`}><Price cents={entry.ev_cents} signed /></span>
          <span className="block">{formatChance(entry.profit_chance)} profit</span>
        </span>
        <ArrowRight className="size-5 shrink-0 text-zinc-400" />
      </Link>
    </li>
  );
}
