'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { ArrowUpRight } from '@keyline-icons/react/sharp/icons/arrow-up-right';
import InputWear from '@/components/InputWear';
import Notice from '@/components/Notice';
import OpenDetails from '@/components/OpenDetails';
import Price from '@/components/Price';
import SkinImage from '@/components/SkinImage';
import { formatChance, formatFloatRange, steamListingUrl } from '@/lib/format';
import { skinHref } from '@/lib/slug';
import { contractHref } from '@/lib/tradeup/build-url';
import type { TradeupLeaderboardEntry, TradeupLeaderboardOutcome } from '@/lib/tradeup/types';

// A leaderboard contract with only what an opened row shows of each outcome.
export type ContractRowEntry = Omit<TradeupLeaderboardEntry, 'outcomes'> & {
  outcomes: Pick<TradeupLeaderboardOutcome, 'skin_id' | 'skin_name' | 'image_url' | 'probability' | 'expected_wear' | 'net_cents' | 'sold_30d'>[];
};

// A contract on the leaderboard. The page draws the row itself; this adds what to
// buy and what can come out once someone opens it.
export default function OpenContract({ entry, summary }: { entry: ContractRowEntry; summary: ReactNode }) {
  return <OpenDetails className="tabular-nums" summary={summary}>{() => <ContractDetails entry={entry} />}</OpenDetails>;
}

function ContractDetails({ entry }: { entry: ContractRowEntry }) {
  const { inputs, total_cost_cents: cost } = entry;
  const [input] = inputs;
  const isMix = inputs.length > 1;
  const profitable = entry.outcomes.filter((outcome) => outcome.net_cents > cost);
  const losing = entry.outcomes.filter((outcome) => outcome.net_cents <= cost);

  return (
    <div className="grid gap-section border-t border-white/10 bg-white/[0.03] p-panel lg:grid-cols-[18rem_minmax(0,1fr)]">
      <div className="space-y-group">
        <h2 className="text-base font-medium text-white">What to buy</h2>
        {isMix && (
          <ul className="divide-y divide-white/10">
            {inputs.map((part) => (
              <li key={part.market_hash_name}>
                <a href={steamListingUrl(part.market_hash_name)} target="_blank" rel="noreferrer" className="group/buy flex min-h-11 items-center gap-related py-item-y text-sm">
                  <SkinImage src={part.image_url} width={48} height={36} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-white group-hover/buy:underline">{part.quantity}× {part.skin_name}</span>
                    <span className="block text-zinc-300"><InputWear input={part} anyFloat={entry.any_float} /></span>
                    <span className="block text-zinc-400">{part.collection_name}</span>
                  </span>
                  <span className="shrink-0 text-right text-white">
                    <Price cents={part.total_cents} />
                    {!part.cost_checked && <span className="block text-zinc-400">estimate</span>}
                  </span>
                  <ArrowUpRight className="size-4 shrink-0 text-zinc-400" /><span className="sr-only">(opens Steam in a new tab)</span>
                </a>
              </li>
            ))}
          </ul>
        )}
        <dl className="space-y-related text-sm [&_dd]:text-right [&_dd]:text-white [&_dt]:text-zinc-400 [&>div]:flex [&>div]:justify-between [&>div]:gap-sibling">
          {!isMix && <div><dt>Cheapest copy</dt><dd><Price cents={input.price_cents} /></dd></div>}
          <div><dt>All {entry.num_inputs} {isMix ? 'skins' : 'copies'}</dt><dd><Price cents={cost} /></dd></div>
          {!isMix && (
            <div>
              <dt>{entry.any_float ? 'Float' : 'Average float'}</dt>
              <dd>{entry.any_float ? `Any (${formatFloatRange(input.wear_float_range)})` : formatFloatRange(input.required_float_range)}</dd>
            </div>
          )}
          {isMix && <div><dt>Float</dt><dd>{entry.any_float ? 'Any in these wears' : 'Inside the range of each skin'}</dd></div>}
          <div><dt>You keep on average</dt><dd><Price cents={entry.expected_return_cents} /></dd></div>
          {!isMix && <div><dt>{entry.contract_type === 'gold' ? 'Case' : 'Collection'}</dt><dd>{input.collection_name}</dd></div>}
        </dl>
        {!entry.cost_checked && (
          <p className="text-sm text-zinc-400">{isMix ? 'An estimate assumes every copy costs the lowest price. Expect to pay more.' : 'The total assumes every copy costs the lowest price. Expect to pay more.'}</p>
        )}
        <div className="flex flex-wrap gap-related">
          {!isMix && (
            <a href={steamListingUrl(input.market_hash_name)} target="_blank" rel="noreferrer" className="primary-action">
              Buy on Steam <ArrowUpRight className="size-4" /><span className="sr-only">(opens in a new tab)</span>
            </a>
          )}
          <Link href={contractHref(entry)} prefetch={false} className={isMix ? 'primary-action' : 'secondary-action'}>Open in builder</Link>
          {!isMix && <Link href={skinHref(input.skin_name)} prefetch={false} className="secondary-action">All prices</Link>}
        </div>
      </div>

      <div className="space-y-section">
        {entry.slow_chance > 0 && (
          <Notice><p>There’s a {formatChance(entry.slow_chance)} chance of a skin that sells less than once a week. It could take a while to get your money back.</p></Notice>
        )}
        {([
          ['You come out ahead', profitable, 'bg-green-400'],
          ['You lose money', losing, 'dither-fill text-zinc-500'],
        ] as const).map(([title, outcomes, swatch]) => outcomes.length > 0 && (
          <div key={title}>
            <h2 className="flex items-center gap-related text-base font-medium text-white">
              <span aria-hidden className={`h-3 w-3 ${swatch}`} />{title}
            </h2>
            <ul className={`mt-related grid gap-x-section ${outcomes.length > 4 ? 'xl:grid-cols-2' : 'max-w-xl'}`}>
              {outcomes.map((outcome) => (
                <li key={`${outcome.skin_id}:${outcome.expected_wear}`}>
                  <Link href={skinHref(outcome.skin_name)} prefetch={false} className="flex min-h-11 items-center gap-related py-bound text-sm text-zinc-200 hover:text-white hover:underline">
                    <SkinImage src={outcome.image_url} width={48} height={36} />
                    <span className="min-w-0 flex-1">
                      {outcome.skin_name}
                      <span className="block text-zinc-400">{outcome.expected_wear}{outcome.sold_30d != null && `, ${outcome.sold_30d.toLocaleString('en-US')} sold a month`}</span>
                    </span>
                    <span className="w-14 text-right text-zinc-300">{formatChance(outcome.probability)}</span>
                    <span className="min-w-20 shrink-0 text-right text-white"><Price cents={outcome.net_cents} /><span className="block text-zinc-400">you keep</span></span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}
