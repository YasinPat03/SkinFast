import Link from 'next/link';
import { ChevronDown } from '@keyline-icons/react/sharp/icons/chevron-down';
import { ArrowUpRight } from '@keyline-icons/react/sharp/icons/arrow-up-right';
import { RewardChest } from 'trazo-stickers';
import DataStatusNotice from '@/components/DataStatusNotice';
import LeaderboardFilters, { type LeaderboardFilterValues } from '@/components/LeaderboardFilters';
import Notice from '@/components/Notice';
import OutcomeStrip from '@/components/OutcomeStrip';
import SkinImage from '@/components/SkinImage';
import { formatChance, formatFloatRange, formatPrice, formatSignedPercent, formatSignedPrice, steamListingUrl } from '@/lib/format';
import { type DataStatus, getDataStatus } from '@/lib/market/status';
import { getTradeupLeaderboard } from '@/lib/tradeup';
import { contractHref } from '@/lib/tradeup/build-url';
import type { LeaderboardSort, TradeupLeaderboardEntry } from '@/lib/tradeup/types';

export const metadata = {
  title: 'Best Tradeups | SkinFast',
  description: 'CS2 tradeup contracts that still pay after Steam’s fees, costed from the listings you would really buy.',
  openGraph: {
    title: 'Best CS2 Tradeup Contracts | SkinFast',
    description: 'CS2 tradeup contracts that still pay after Steam’s fees, costed from the listings you would really buy.',
  },
  twitter: {
    card: 'summary',
    title: 'Best CS2 Tradeup Contracts | SkinFast',
    description: 'CS2 tradeup contracts that still pay after Steam’s fees, costed from the listings you would really buy.',
  },
};

const PAGE_SIZE = 40;
const FULL_SIZE = 100;

type Params = Record<'minCost' | 'maxCost' | 'floats' | 'sort' | 'show', string | string[] | undefined>;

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
  const filters: LeaderboardFilterValues = {
    minCost: first(params.minCost),
    maxCost: first(params.maxCost),
    specificFloats: first(params.floats) === 'specific',
    sort,
  };
  const limit = first(params.show) === 'all' ? FULL_SIZE : PAGE_SIZE;

  const [leaderboard, dataStatus] = await Promise.all([
    getTradeupLeaderboard({
      minCostCents: toCents(filters.minCost),
      maxCostCents: toCents(filters.maxCost),
      limit,
      floatMode: filters.specificFloats ? 'specific' : 'wear',
      sort,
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
            <h1 className="font-pixel text-pixel-1 text-white">Best tradeups</h1>
            <p className="max-w-3xl text-base text-pretty text-zinc-300">
              Buy ten of the same skin, or five for a knife or gloves, and trade them up. Every figure is after Steam’s fees.
            </p>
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
            <div><dt>Specific floats</dt><dd>Contracts here work with any float in the listed wear. Turn the switch on to include ones that only work inside a float range, and check floats before buying those.</dd></div>
            <div><dt>Left out</dt><dd>Contracts with an outcome that isn’t listed or has no recorded sale, and contracts where there aren’t enough copies for sale.</dd></div>
            <div><dt>Souvenirs</dt><dd>Souvenir skins can go in, but what comes out is always a normal skin.</dd></div>
          </dl>
        </details>
      </div>
    </div>
  );
}

function ContractRow({ entry, rank }: { entry: TradeupLeaderboardEntry; rank: number }) {
  const { input, total_cost_cents: cost } = entry;
  const evColor = entry.ev_cents >= 0 ? 'text-green-400' : 'text-red-400';

  return (
    <li>
      <details className="tabular-nums">
        <summary className="contract-row px-panel py-item hover:bg-white/5 focus-visible:-outline-offset-2">
          <span className="text-sm text-zinc-400 max-lg:hidden"><span className="sr-only">Rank </span>{rank}</span>

          <span className="flex min-w-0 items-center gap-sibling">
            <SkinImage src={input.image_url} width={72} height={54} eager={rank <= 8} className="max-sm:w-14" />
            <span className="min-w-0">
              <span className="block text-base font-medium text-white">
                <span className="text-zinc-400">{entry.num_inputs}×</span> {input.skin_name}
              </span>
              <span className="block text-sm text-zinc-300">
                {input.is_souvenir && <span className="text-yellow-300">Souvenir </span>}
                {input.wear_name}
                {!input.any_float && <span className="text-amber-200">, float {formatFloatRange(input.required_float_range)}</span>}
              </span>
            </span>
          </span>

          <span className="flex items-center gap-related max-lg:order-last max-lg:col-span-full">
            <span className="w-14 shrink-0 text-sm font-medium text-white max-lg:w-24">{formatChance(entry.profit_chance)}<span aria-hidden className="font-normal text-zinc-300 lg:hidden"> profit</span></span>
            <OutcomeStrip label="chance of profit" segments={entry.outcomes.map((outcome) => ({ share: outcome.probability, good: outcome.net_cents > cost }))} />
            <span className="min-w-28 shrink-0 text-right text-sm text-zinc-300 lg:hidden">{entry.cost_checked ? 'Cost' : 'Est. cost'} {formatPrice(cost)}</span>
          </span>

          <span className="text-right text-base text-white max-lg:hidden">
            <span className="sr-only">Cost </span>{formatPrice(cost)}
            {!entry.cost_checked && <span className="block text-sm text-zinc-400">estimate</span>}
          </span>
          <span className={`text-right text-base font-semibold ${evColor}`}>
            <span className="sr-only">Expected value </span><span aria-hidden className="text-sm font-normal text-zinc-300 lg:hidden">EV </span>{formatSignedPrice(entry.ev_cents)}
            <span className="block text-sm font-normal lg:hidden"><span className="text-zinc-300">ROI </span>{formatSignedPercent(entry.roi_percent)}</span>
          </span>
          <span className={`text-right text-base max-lg:hidden ${evColor}`}><span className="sr-only">ROI </span>{formatSignedPercent(entry.roi_percent)}</span>
          <ChevronDown className="chevron size-5 justify-self-end text-zinc-400" />
        </summary>

        <ContractDetails entry={entry} />
      </details>
    </li>
  );
}

function ContractDetails({ entry }: { entry: TradeupLeaderboardEntry }) {
  const { input, total_cost_cents: cost } = entry;
  const profitable = entry.outcomes.filter((outcome) => outcome.net_cents > cost);
  const losing = entry.outcomes.filter((outcome) => outcome.net_cents <= cost);

  return (
    <div className="grid gap-section border-t border-white/10 bg-white/[0.03] p-panel lg:grid-cols-[18rem_minmax(0,1fr)]">
      <div className="space-y-group">
        <h2 className="text-base font-medium text-white">What to buy</h2>
        <dl className="space-y-related text-sm [&_dd]:text-right [&_dd]:text-white [&_dt]:text-zinc-400 [&>div]:flex [&>div]:justify-between [&>div]:gap-sibling">
          <div><dt>Cheapest copy</dt><dd>{formatPrice(input.price_cents)}</dd></div>
          <div><dt>All {entry.num_inputs} copies</dt><dd>{formatPrice(cost)}</dd></div>
          <div>
            <dt>{input.any_float ? 'Float' : 'Average float'}</dt>
            <dd>{input.any_float ? `Any (${formatFloatRange(input.wear_float_range)})` : formatFloatRange(input.required_float_range)}</dd>
          </div>
          <div><dt>You keep on average</dt><dd>{formatPrice(entry.expected_return_cents)}</dd></div>
          <div><dt>{entry.contract_type === 'gold' ? 'Case' : 'Collection'}</dt><dd>{entry.collection_name}</dd></div>
        </dl>
        {!entry.cost_checked && (
          <p className="text-sm text-zinc-400">The total assumes every copy costs the lowest price. Expect to pay more.</p>
        )}
        <div className="flex flex-wrap gap-related">
          <a href={steamListingUrl(input.market_hash_name)} target="_blank" rel="noreferrer" className="primary-action">
            Buy on Steam <ArrowUpRight className="size-4" /><span className="sr-only">(opens in a new tab)</span>
          </a>
          <Link href={contractHref(entry)} prefetch={false} className="secondary-action">Open in builder</Link>
          <Link href={`/skin/${input.skin_id}`} prefetch={false} className="secondary-action">All prices</Link>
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
                  <Link href={`/skin/${outcome.skin_id}`} prefetch={false} className="flex min-h-11 items-center gap-related py-bound text-sm text-zinc-200 hover:text-white hover:underline">
                    <SkinImage src={outcome.image_url} width={48} height={36} />
                    <span className="min-w-0 flex-1">
                      {outcome.skin_name}
                      <span className="block text-zinc-400">{outcome.expected_wear}{outcome.sold_30d != null && `, ${outcome.sold_30d.toLocaleString('en-US')} sold a month`}</span>
                    </span>
                    <span className="w-14 text-right text-zinc-300">{formatChance(outcome.probability)}</span>
                    <span className="w-20 text-right text-white">{formatPrice(outcome.net_cents)}<span className="block text-zinc-400">you keep</span></span>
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
