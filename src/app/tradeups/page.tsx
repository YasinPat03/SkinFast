import Link from 'next/link';
import { ChevronDown } from '@keyline-icons/react/sharp/icons/chevron-down';
import { RewardChest } from 'trazo-stickers';
import OpenContract, { type ContractRowEntry } from '@/components/ContractDetails';
import DataStatusNotice from '@/components/DataStatusNotice';
import LeaderboardFilters, { type LeaderboardFilterValues } from '@/components/LeaderboardFilters';
import InputWear from '@/components/InputWear';
import OutcomeStrip from '@/components/OutcomeStrip';
import Price from '@/components/Price';
import SkinImage from '@/components/SkinImage';
import { formatChance, formatSignedPercent } from '@/lib/format';
import { type DataStatus, getDataStatus } from '@/lib/market/status';
import { pageMetadata } from '@/lib/page-metadata';
import { getTradeupLeaderboard } from '@/lib/tradeup';
import { contractMakeup } from '@/lib/tradeup/describe';
import type { LeaderboardInputs, LeaderboardSort, TradeupLeaderboardEntry } from '@/lib/tradeup/types';

export const metadata = pageMetadata({
  title: 'Best CS2 Trade Ups Right Now, After Fees',
  description: 'CS2 trade up contracts that still make a profit after Steam’s fees, costed from the listings you would really buy.',
  path: '/tradeups',
});

const PAGE_SIZE = 40;
const FULL_SIZE = 100;

type Params = Record<'minCost' | 'maxCost' | 'floats' | 'sort' | 'skins' | 'show', string | string[] | undefined>;

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? '';
}

function toCents(value: string): number | undefined {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed * 100) : undefined;
}

export default async function TradeupsPage({ searchParams }: { searchParams: Promise<Partial<Params>> }) {
  const params = await searchParams;
  const requestedSort = first(params.sort);
  const sort: LeaderboardSort = requestedSort === 'roi' || requestedSort === 'chance' ? requestedSort : 'ev';
  const requestedInputs = first(params.skins);
  const inputs: LeaderboardInputs = requestedInputs === 'single' || requestedInputs === 'mixed' ? requestedInputs : 'all';
  const filters: LeaderboardFilterValues = {
    minCost: first(params.minCost),
    maxCost: first(params.maxCost),
    specificFloats: first(params.floats) === 'specific',
    sort,
    inputs,
  };
  const limit = first(params.show) === 'all' ? FULL_SIZE : PAGE_SIZE;

  const [leaderboard, dataStatus] = await Promise.all([
    getTradeupLeaderboard({
      minCostCents: toCents(filters.minCost),
      maxCostCents: toCents(filters.maxCost),
      limit,
      floatMode: filters.specificFloats ? 'specific' : 'wear',
      sort,
      inputs,
    }),
    // The page must still render if the status query fails; the notice then says so.
    getDataStatus().catch((error): DataStatus | null => {
      console.error('[tradeups] data status unavailable', error);
      return null;
    }),
  ]);

  const { entries, total_matches: total } = leaderboard;
  const moreParams = new URLSearchParams(
    Object.entries(params).flatMap(([key, value]) => (first(value) ? [[key, first(value)]] : [])),
  );
  moreParams.set('show', 'all');

  return (
    <div className="flex flex-1 flex-col items-center p-page">
      <div className="panel group/board w-full max-w-6xl">
        <div className="space-y-section p-panel">
          <div className="space-y-related">
            <h1 className="font-pixel text-pixel-1 text-white">Best CS2 trade ups</h1>
            <p className="max-w-3xl text-base text-pretty text-zinc-300">
              Buy ten skins, or five for a knife or gloves, and trade them up. Some contracts use one skin, others mix skins from several collections. Every figure is after Steam’s fees.
            </p>
            <p className="text-sm"><Link href="/guides/how-trade-ups-work" className="text-action inline-flex min-h-11 items-center">How trade ups work</Link></p>
          </div>

          <LeaderboardFilters applied={filters} />

          <DataStatusNotice status={dataStatus} />
        </div>

        {entries.length === 0 ? (
          <div className="flex flex-col items-center gap-group border-t border-white/10 px-panel py-region text-center">
            <RewardChest size={96} />
            <p className="max-w-prose text-base text-balance text-zinc-200">
              {filters.minCost || filters.maxCost
                ? 'No contracts cost that much. Widen the cost range to see some.'
                : filters.inputs === 'mixed'
                  ? 'No mix of skins makes money on average right now.'
                  : 'No contract has a listing and a recent sale for every outcome yet.'}
              {!filters.specificFloats && ' Contracts that need specific floats are hidden.'}
            </p>
            <Link href="/tradeups" className="secondary-action">Show all contracts</Link>
          </div>
        ) : (
          <div className="transition-opacity duration-150 group-has-[[data-pending]]/board:opacity-50">
            {/* Column names for the eye; each figure carries its own label for screen readers. */}
            <div aria-hidden className="contract-row border-y border-white/10 px-panel py-item-y text-sm text-zinc-400 max-lg:hidden">
              <span />
              <span>Buy</span>
              <span>Chance of profit</span>
              <span className="text-right">Cost</span>
              <span className="text-right">Expected value</span>
              <span className="text-right">ROI</span>
              <span />
            </div>
            <ol className="divide-y divide-white/10 max-lg:border-t max-lg:border-white/10">
              {entries.map((entry, index) => (
                <ContractRow key={entry.id} entry={entry} rank={index + 1} />
              ))}
            </ol>
            <div className="flex flex-wrap items-center justify-between gap-x-section gap-y-related border-t border-white/10 px-panel py-item text-sm text-zinc-300">
              <p className="tabular-nums">
                Showing {entries.length} of {total.toLocaleString('en-US')} contracts
              </p>
              {entries.length < Math.min(total, FULL_SIZE) && (
                <Link href={`/tradeups?${moreParams}`} scroll={false} className="secondary-action">
                  Show {Math.min(total, FULL_SIZE)}
                </Link>
              )}
            </div>
          </div>
        )}

        <details className="border-t border-white/10 text-sm text-zinc-300">
          <summary className="flex min-h-11 items-center gap-related px-panel py-item font-medium text-zinc-200 hover:text-white">
            <ChevronDown className="chevron size-4 text-zinc-400" />
            How these figures are worked out
          </summary>
          <dl className="grid gap-group px-panel pb-panel leading-6 md:grid-cols-2 [&_dd]:max-w-prose [&_dt]:font-medium [&_dt]:text-white">
            <div><dt>Cost</dt><dd>The price of every copy you’d buy, read from Steam’s listings one by one. Each copy you take makes the next one dearer. Where it says estimate, we haven’t read them all yet and assume every copy costs the lowest price.</dd></div>
            <div><dt>Expected value</dt><dd>What you keep on average after selling the result, minus the cost. Steam takes about 13% of every sale. Prices are the middle of up to 15 recent sales, so one odd sale can’t move them.</dd></div>
            <div><dt>Chance of profit</dt><dd>How often you’d keep more than the contract cost after selling. In the bar, every block is one outcome.</dd></div>
            <div><dt>Mixes</dt><dd>We search every collection for the skins that pay best together, with no limit on how many collections go in. A mix is listed only if it makes money on average. If two mixes are more than half the same, you see the better one.</dd></div>
            <div><dt>Specific floats</dt><dd>Contracts here work with any float in the listed wear. Turn the switch on to include ones that only work inside a float range, and check floats before buying those. In a mix, keep every copy inside the range shown for it.</dd></div>
            <div><dt>Left out</dt><dd>Contracts with an outcome that isn’t listed or has no recorded sale, and contracts where there aren’t enough copies for sale.</dd></div>
            <div><dt>Souvenirs</dt><dd>Souvenir skins can go in, but what comes out is always a normal skin.</dd></div>
          </dl>
        </details>
      </div>
    </div>
  );
}

function forRow(entry: TradeupLeaderboardEntry): ContractRowEntry {
  return {
    ...entry,
    outcomes: entry.outcomes.map(({ skin_id, skin_name, image_url, probability, expected_wear, net_cents, sold_30d }) => (
      { skin_id, skin_name, image_url, probability, expected_wear, net_cents, sold_30d }
    )),
  };
}

function ContractRow({ entry, rank }: { entry: TradeupLeaderboardEntry; rank: number }) {
  const { inputs, total_cost_cents: cost } = entry;
  const evColor = entry.ev_cents >= 0 ? 'text-green-400' : 'text-red-400';

  return (
    <li>
      <OpenContract entry={forRow(entry)} summary={
        <summary className="contract-row px-panel py-item hover:bg-white/5 focus-visible:-outline-offset-2">
          <span className="text-sm text-zinc-400 max-lg:hidden"><span className="sr-only">Rank </span>{rank}</span>

          {inputs.length === 1 ? (
            <span className="flex min-w-0 items-center gap-sibling">
              <SkinImage src={inputs[0].image_url} width={72} height={54} eager={rank <= 8} className="max-sm:w-14" />
              <span className="min-w-0">
                <span className="block text-base font-medium text-white">
                  <span className="text-zinc-400">{entry.num_inputs}×</span> {inputs[0].skin_name}
                </span>
                <span className="block text-sm text-zinc-300"><InputWear input={inputs[0]} anyFloat={entry.any_float} /></span>
              </span>
            </span>
          ) : (
            // On phones the names take the whole width, with the figures on a line below.
            <span className="min-w-0 space-y-bound max-sm:col-span-2">
              {inputs.map((input) => (
                <span key={input.market_hash_name} className="flex items-center gap-sibling">
                  {/* As wide as the picture of a single skin, so names line up down the list. */}
                  <span className="flex w-14 shrink-0 justify-center sm:w-18">
                    <SkinImage src={input.image_url} width={48} height={36} eager={rank <= 8} />
                  </span>
                  <span className="min-w-0 text-sm text-zinc-300">
                    <span className="font-medium text-white"><span className="font-normal text-zinc-400">{input.quantity}×</span> {input.skin_name}</span>{' '}
                    <InputWear input={input} anyFloat={entry.any_float} />
                  </span>
                </span>
              ))}
              <span className="flex gap-sibling text-sm text-zinc-300">
                <span aria-hidden className="w-14 shrink-0 sm:w-18" />{contractMakeup(entry)}
              </span>
            </span>
          )}

          <span className="flex items-center gap-related max-lg:order-last max-lg:col-span-full">
            <span className="w-14 shrink-0 text-sm font-medium text-white max-lg:w-20">{formatChance(entry.profit_chance)}<span aria-hidden className="font-normal text-zinc-300 lg:hidden"> profit</span></span>
            <OutcomeStrip label="chance of profit" segments={entry.outcomes.map((outcome) => ({ share: outcome.probability, good: outcome.net_cents > cost }))} />
            <span className="min-w-32 shrink-0 text-right text-sm text-zinc-300 lg:hidden">{entry.cost_checked ? 'Cost' : 'Est. cost'} <Price cents={cost} /></span>
          </span>

          <span className="text-right text-base text-white max-lg:hidden">
            <span className="sr-only">Cost </span><Price cents={cost} />
            {!entry.cost_checked && <span className="block text-sm text-zinc-400">estimate</span>}
          </span>
          <span className={`text-right text-base font-semibold ${evColor} ${inputs.length > 1 ? 'max-sm:order-1 max-sm:col-span-full max-sm:flex max-sm:items-baseline max-sm:justify-between' : ''}`}>
            <span><span className="sr-only">Expected value </span><span aria-hidden className="text-sm font-normal text-zinc-300 lg:hidden">EV </span><Price cents={entry.ev_cents} signed /></span>
            <span className="block text-sm font-normal lg:hidden"><span className="text-zinc-300">ROI </span>{formatSignedPercent(entry.roi_percent)}</span>
          </span>
          <span className={`text-right text-base max-lg:hidden ${evColor}`}><span className="sr-only">ROI </span>{formatSignedPercent(entry.roi_percent)}</span>
          <ChevronDown className="chevron size-5 justify-self-end text-zinc-400" />
        </summary>
      } />
    </li>
  );
}
