import { ChevronDown } from '@keyline-icons/react/sharp/icons/chevron-down';
import { formatPrice } from '@/lib/format';
import { KEY_CENTS } from '@/lib/tradeup/cases';

export default function CaseMethod() {
  return (
    <details className="border-t border-white/10 text-sm text-zinc-300">
      <summary className="flex min-h-11 items-center gap-related px-panel py-item font-medium text-zinc-200 hover:text-white">
        <ChevronDown className="chevron size-4 text-zinc-400" />
        How these figures are worked out
      </summary>
      <dl className="grid gap-group px-panel pb-panel leading-6 md:grid-cols-2 [&_dd]:max-w-prose [&_dt]:font-medium [&_dt]:text-white">
        <div><dt>Cost</dt><dd>The cheapest listing of the case on Steam, plus {formatPrice(KEY_CENTS)} for a key.</dd></div>
        <div><dt>You get back</dt><dd>What everything in the case sells for after Steam’s fees, weighted by how often it drops. Prices are the middle of up to 15 recent sales.</dd></div>
        <div><dt>Rarity odds</dt><dd>The ones Valve’s partner in China published in 2017. Skins of one rarity are equally likely, and one in ten is StatTrak.</dd></div>
        <div><dt>Wear odds</dt><dd>Valve has never published these. We use what players have measured from their own drops, so this is the least certain part.</dd></div>
      </dl>
    </details>
  );
}
