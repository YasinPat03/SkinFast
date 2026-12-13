import Link from 'next/link';
import SearchBar from '@/components/SearchBar';
import { type DataStatus, getDataStatus } from '@/lib/market/status';
import { getTradeupLeaderboard } from '@/lib/tradeup';
import type { TradeupLeaderboardEntry } from '@/lib/tradeup/types';
import CostFilterForm from '@/components/CostFilterForm';
import DataStatusNotice from '@/components/DataStatusNotice';

export const metadata = {
  title: 'Best Tradeups | SkinFast',
  description: 'Browse the best expected-value CS2 tradeup contracts using Steam Community Market price data.',
  openGraph: {
    title: 'Best CS2 Tradeup Contracts | SkinFast',
    description: 'Browse the best expected-value CS2 tradeup contracts using Steam Community Market price data.',
  },
  twitter: {
    card: 'summary',
    title: 'Best CS2 Tradeup Contracts | SkinFast',
    description: 'Browse the best expected-value CS2 tradeup contracts using Steam Community Market price data.',
  },
};

function formatPrice(cents: number | null): string {
  if (cents == null) return '-';
  return `$${(cents / 100).toFixed(2)}`;
}

function formatFloatRange(range: [number, number]): string {
  return `${range[0].toFixed(3)}\u2013${range[1].toFixed(3)}`;
}

function parseCostParam(value: string | string[] | undefined): number | undefined {
  if (Array.isArray(value)) return parseCostParam(value[0]);
  if (!value) return undefined;

  const parsed = Number.parseFloat(value);
  if (!Number.isFinite(parsed) || parsed < 0) return undefined;

  return Math.round(parsed * 100);
}

export default async function TradeupsPage({
  searchParams,
}: {
  searchParams: Promise<{ minCost?: string; maxCost?: string }>;
}) {
  const params = await searchParams;
  const minCostCents = parseCostParam(params.minCost);
  const maxCostCents = parseCostParam(params.maxCost);

  const [leaderboard, dataStatus] = await Promise.all([
    getTradeupLeaderboard({ minCostCents, maxCostCents, limit: 40 }),
    // The page must still render if the status query fails; the notice then says so.
    getDataStatus().catch((error): DataStatus | null => {
      console.error('[tradeups] data status unavailable', error);
      return null;
    }),
  ]);

  return (
    <div className="flex flex-1 flex-col items-center gap-6 px-4 py-6 sm:gap-8 sm:px-8 sm:py-8">
      <SearchBar />

      <div className="w-full max-w-6xl space-y-6">
        <section className="space-y-5 rounded-2xl border border-white/10 bg-zinc-950/90 p-4 sm:p-6">
          <div className="space-y-2">
            <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">
              Best Tradeups
            </h1>
            <p className="text-sm leading-6 text-zinc-300">
              Ranked by expected value before Steam fees.
            </p>
          </div>

          <CostFilterForm
            defaultMinCost={params.minCost}
            defaultMaxCost={params.maxCost}
          />

          <details className="border-t border-white/10 text-sm leading-6 text-zinc-400">
            <summary className="pt-4 font-medium text-violet-200 hover:text-white">How pricing works</summary>
            <p className="mt-3 max-w-prose">
              Each contract uses 10 identical skins, or 5 for knives and gloves. Souvenir inputs lose their
              souvenir attributes and produce normal items. Steam listings show wear, not float. Check whether
              the contract accepts any float in that wear or requires a narrower range.
            </p>
            <p className="mt-3 max-w-prose">
              Costs use the lowest cached Steam listing in USD. A qualifying float may cost more.
              Returns use the average of the last five recorded sales for each outcome’s wear.
              Every input and outcome must have an active listing.
            </p>
          </details>

          <DataStatusNotice status={dataStatus} />
        </section>

        <p className="text-sm text-zinc-200">
          Showing <strong className="text-white">{leaderboard.entries.length}</strong> of {leaderboard.total_matches.toLocaleString()} matching contracts
        </p>
        {leaderboard.entries.length === 0 ? (
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/30 p-8 text-sm text-zinc-400">
            {minCostCents == null && maxCostCents == null
              ? 'No contract currently has an active listing and a recorded sale price for every possible outcome.'
              : 'No tradeups matched this contract-cost range.'}
          </div>
        ) : (
          <div className="space-y-4">
            {leaderboard.entries.map((entry, index) => (
              <TradeupCard key={entry.id} entry={entry} rank={index + 1} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function TradeupCard({ entry, rank }: { entry: TradeupLeaderboardEntry; rank: number }) {
  const evPositive = entry.ev_cents >= 0;
  const topOutcomes = entry.outcomes.slice(0, 3);

  return (
    <article className="rounded-2xl border border-white/10 bg-zinc-950/90 tabular-nums">
      <div className="flex flex-col gap-5 p-4 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <span className="rounded-full border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-xs font-medium text-zinc-400">
                #{rank}
              </span>
              <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                entry.contract_type === 'gold'
                  ? 'bg-amber-500/10 text-amber-300'
                  : 'bg-blue-500/10 text-blue-300'
              }`}>
                {entry.contract_type === 'gold' ? 'Case Tradeup' : 'Collection Tradeup'}
              </span>
              <span className="text-sm text-zinc-400">
                {entry.collection_name}
              </span>
            </div>

            <div className="flex items-center gap-3">
              {entry.input.image_url && (
                <img
                  src={entry.input.image_url}
                  alt={`${entry.input.skin_name} CS2 skin`}
                  className="h-14 w-16 shrink-0 object-contain sm:h-20 sm:w-28"
                />
              )}
              <div className="space-y-1">
                <Link
                  href={`/skin/${entry.input.skin_id}`}
                  className="block text-xl font-semibold text-white transition-colors hover:text-blue-300"
                >
                  {entry.num_inputs}x {entry.input.skin_name}
                </Link>
                <div className="text-sm text-zinc-400">
                  {entry.input.wear_name}
                  {entry.input.is_souvenir && (
                    <span className="ml-2 rounded bg-yellow-500/10 px-1.5 py-0.5 text-[10px] font-medium uppercase text-yellow-300">
                      souvenir
                    </span>
                  )}
                </div>
                <div className={`text-sm ${entry.input.any_float ? 'text-green-400/90' : 'text-amber-400'}`}>
                  {entry.input.any_float
                    ? `Any ${entry.input.wear_name} float works`
                    : `Needs an average input float of ${formatFloatRange(entry.input.required_float_range)}`}
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:w-96 lg:shrink-0">
            <Metric label="Total cost">
              <span className="text-white">{formatPrice(entry.total_cost_cents)}</span>
            </Metric>
            <Metric label="Return">
              <span className="text-white">{formatPrice(entry.expected_return_cents)}</span>
            </Metric>
            <Metric label="Expected value">
              <span className={evPositive ? 'text-green-400' : 'text-red-400'}>
                {evPositive ? '+' : ''}{formatPrice(entry.ev_cents)}
              </span>
            </Metric>
            <Metric label="ROI">
              <span className={evPositive ? 'text-green-400' : 'text-red-400'}>
                {entry.roi_percent > 0 ? '+' : ''}{entry.roi_percent.toFixed(2)}%
              </span>
            </Metric>
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs uppercase tracking-[0.24em] text-zinc-400">Top outcomes</div>
              </div>
              <div className="text-xs text-zinc-400">
                Avg of last 5 sales
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-3">
              {topOutcomes.map((outcome) => (
                <Link
                  key={`${entry.id}:${outcome.skin_id}`}
                  href={`/skin/${outcome.skin_id}`}
                  className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-3 transition-colors hover:border-zinc-600"
                >
                  <div className="flex items-center gap-3 md:flex-col md:items-start">
                    {outcome.image_url && (
                      <img
                        src={outcome.image_url}
                        alt={`${outcome.skin_name} CS2 skin`}
                        className="h-14 w-20 flex-shrink-0 object-contain"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium text-white">
                        {outcome.skin_name}
                      </div>
                      <div className="text-xs text-zinc-400">
                        {outcome.expected_wear} / {(outcome.probability * 100).toFixed(1)}%
                      </div>
                      <div className="mt-2 text-sm text-zinc-300">
                        {formatPrice(outcome.price_cents)}
                      </div>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-4">
            <div className="text-xs uppercase tracking-[0.24em] text-zinc-400">Input pricing</div>
            <div className="mt-3 text-sm text-zinc-400">
              <div className="flex items-center justify-between gap-3">
                <span>Per input</span>
                <span className="text-zinc-300">{formatPrice(entry.input.price_cents)}</span>
              </div>
              <div className="mt-2 flex items-center justify-between gap-3">
                <span>Wear</span>
                <span className="text-zinc-300">{entry.input.is_souvenir ? 'Souvenir ' : ''}{entry.input.wear_name}</span>
              </div>
              <div className="mt-2 flex items-center justify-between gap-3">
                <span>{entry.input.any_float ? 'Input floats' : 'Required avg float'}</span>
                <span className={entry.input.any_float ? 'text-zinc-300' : 'text-amber-400'}>
                  {formatFloatRange(entry.input.required_float_range)}
                  {entry.input.any_float ? ' (any)' : ''}
                </span>
              </div>
              {!entry.input.any_float && (
                <div className="mt-2 flex items-center justify-between gap-3">
                  <span>{entry.input.wear_name} floats</span>
                  <span className="text-zinc-300">{formatFloatRange(entry.input.wear_float_range)}</span>
                </div>
              )}
              <div className="mt-2 flex items-center justify-between gap-3">
                <span>Contract size</span>
                <span className="text-zinc-300">{entry.num_inputs} inputs</span>
              </div>
              <div className="mt-2 flex items-center justify-between gap-3">
                <span>Best priced outcome</span>
                <span className="text-zinc-300">{formatPrice(entry.best_outcome_price_cents)}</span>
              </div>
            </div>
          </div>
        </div>

        <details className="rounded-xl border border-zinc-800 bg-zinc-950/50">
          <summary className="cursor-pointer px-4 py-3 text-sm font-medium text-zinc-300 hover:text-white">
            All outcomes ({entry.outcome_count})
          </summary>
          <div className="border-t border-zinc-800 px-4 py-3">
            <div className="space-y-2">
              {entry.outcomes.map((outcome) => (
                <div
                  key={`${entry.id}:${outcome.skin_id}:${outcome.expected_wear}`}
                  className="flex items-center gap-3 rounded-lg border border-zinc-800 bg-zinc-900/60 px-3 py-2 text-sm"
                >
                  {outcome.image_url && (
                    <img
                      src={outcome.image_url}
                      alt={`${outcome.skin_name} CS2 skin`}
                      className="h-12 w-16 flex-shrink-0 object-contain"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <Link
                      href={`/skin/${outcome.skin_id}`}
                      className="block truncate text-zinc-200 transition-colors hover:text-blue-300"
                    >
                      {outcome.skin_name}
                    </Link>
                    <div className="text-xs text-zinc-400">
                      {outcome.expected_wear}
                      {outcome.expected_wear === 'Vanilla' ? '' : ` / float ${formatFloatRange(outcome.float_range)}`} / {(outcome.probability * 100).toFixed(1)}% chance
                    </div>
                  </div>
                  <span className="text-zinc-300">
                    {formatPrice(outcome.price_cents)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </details>
      </div>
    </article>
  );
}

function Metric({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col justify-between rounded-xl border border-zinc-800 bg-zinc-900 p-3">
      <div className="text-xs text-zinc-400">{label}</div>
      <div className="mt-1 text-base font-semibold sm:text-lg">{children}</div>
    </div>
  );
}
