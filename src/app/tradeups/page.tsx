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
  searchParams: Promise<{ minCost?: string; maxCost?: string; floats?: string }>;
}) {
  const params = await searchParams;
  const minCostCents = parseCostParam(params.minCost);
  const maxCostCents = parseCostParam(params.maxCost);

  const specificFloats = params.floats === 'specific';

  const [leaderboard, dataStatus] = await Promise.all([
    getTradeupLeaderboard({
      minCostCents,
      maxCostCents,
      limit: 40,
      floatMode: specificFloats ? 'specific' : 'wear',
    }),
    // The page must still render if the status query fails; the notice then says so.
    getDataStatus().catch((error): DataStatus | null => {
      console.error('[tradeups] data status unavailable', error);
      return null;
    }),
  ]);

  return (
    <div className="flex flex-1 flex-col items-center gap-region p-page">
      <SearchBar />

      <div className="w-full max-w-6xl space-y-section">
        <section className="flex flex-col gap-group rounded-2xl border border-white/10 bg-zinc-950/90 p-panel">
          <div className="space-y-related">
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
            defaultSpecificFloats={specificFloats}
          />

          <details className="border-t border-white/10 text-sm leading-6 text-zinc-400">
            <summary className="pt-group font-medium text-violet-200 hover:text-white">How pricing works</summary>
            <p className="mt-sibling max-w-prose">
              Use 10 identical skins, or 5 for knives and gloves. Souvenirs yield normal items.
            </p>
            <p className="mt-sibling max-w-prose">
              By default every contract works with any float in the listed wear. Turn on specific floats to
              include contracts that only work inside a float range; check floats before buying those.
            </p>
            <p className="mt-sibling max-w-prose">
              Costs use the lowest cached listing (USD).
              Returns average the last five sales per wear. Unlisted items are excluded.
            </p>
          </details>

          <DataStatusNotice status={dataStatus} />
        </section>

        {leaderboard.entries.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-zinc-950/90 p-panel text-sm text-zinc-300">
            {minCostCents == null && maxCostCents == null
              ? 'No contracts have complete pricing yet.'
              : 'No tradeups match this cost range.'}
            {!specificFloats && ' Turn on specific floats to see more.'}
          </div>
        ) : (
          <div className="space-y-group">
            <p className="text-sm text-zinc-200">
              {leaderboard.entries.length} of {leaderboard.total_matches.toLocaleString()} contracts
            </p>
            <div className="space-y-section">
              {leaderboard.entries.map((entry, index) => (
                <TradeupCard key={entry.id} entry={entry} rank={index + 1} />
              ))}
            </div>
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
      <div className="flex flex-col gap-group p-panel">
        <div className="flex flex-col gap-group lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-sibling">
            <div className="flex flex-wrap items-center gap-related">
              <span className="rounded-full border border-zinc-700 bg-zinc-950 px-tag text-xs leading-6 font-medium text-zinc-400">
                #{rank}
              </span>
              <span className={`rounded-full px-tag text-xs leading-6 font-medium ${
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

            <div className="flex items-center gap-related">
              {entry.input.image_url && (
                <img
                  src={entry.input.image_url}
                  alt={`${entry.input.skin_name} CS2 skin`}
                  className="h-14 w-16 shrink-0 object-contain sm:h-20 sm:w-28"
                />
              )}
              <div className="space-y-bound">
                <Link
                  href={`/skin/${entry.input.skin_id}`}
                  className="block text-xl font-semibold text-white transition-colors hover:text-blue-300"
                >
                  {entry.num_inputs}x {entry.input.skin_name}
                </Link>
                <div className="text-sm text-zinc-400">
                  {entry.input.wear_name}
                  {entry.input.is_souvenir && (
                    <span className="tag ml-related bg-yellow-500/10 font-medium uppercase text-yellow-300">
                      souvenir
                    </span>
                  )}
                </div>
                <div className={`text-sm ${entry.input.any_float ? 'text-green-400/90' : 'text-amber-400'}`}>
                  {entry.input.any_float
                    ? 'Any float in this wear'
                    : `Required average: ${formatFloatRange(entry.input.required_float_range)}`}
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-sibling lg:w-96 lg:shrink-0">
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

        <div className="grid gap-group lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-card">
            <div className="mb-sibling flex flex-wrap items-center justify-between gap-related">
              <div>
                <div className="text-xs uppercase tracking-[0.24em] text-zinc-400">Top outcomes</div>
              </div>
              <div className="text-xs text-zinc-400">
                Avg of last 5 sales
              </div>
            </div>

            <div className="grid gap-sibling md:grid-cols-3">
              {topOutcomes.map((outcome) => (
                <Link
                  key={`${entry.id}:${outcome.skin_id}`}
                  href={`/skin/${outcome.skin_id}`}
                  className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-item transition-colors hover:border-zinc-600"
                >
                  <div className="flex items-center gap-related md:flex-col md:items-start">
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
                      <div className="mt-bound text-xs text-zinc-400">
                        {outcome.expected_wear} / {(outcome.probability * 100).toFixed(1)}%
                      </div>
                      <div className="mt-related text-sm text-zinc-300">
                        {formatPrice(outcome.price_cents)}
                      </div>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-card">
            <div className="text-xs uppercase tracking-[0.24em] text-zinc-400">Contract details</div>
            <div className="mt-sibling space-y-related text-sm text-zinc-400">
              <div className="flex items-center justify-between gap-sibling">
                <span>Per input</span>
                <span className="text-zinc-300">{formatPrice(entry.input.price_cents)}</span>
              </div>
              <div className="flex items-center justify-between gap-sibling">
                <span>Wear range</span>
                <span className="text-zinc-300">{formatFloatRange(entry.input.wear_float_range)}</span>
              </div>
              <div className="flex items-center justify-between gap-sibling">
                <span>Highest price</span>
                <span className="text-zinc-300">{formatPrice(entry.best_outcome_price_cents)}</span>
              </div>
            </div>
          </div>
        </div>

        <details className="rounded-xl border border-zinc-800 bg-zinc-950/50">
          <summary className="cursor-pointer px-card py-item text-sm font-medium text-zinc-300 hover:text-white">
            All outcomes ({entry.outcome_count})
          </summary>
          <div className="border-t border-zinc-800 p-card">
            <div className="space-y-related">
              {entry.outcomes.map((outcome) => (
                <div
                  key={`${entry.id}:${outcome.skin_id}:${outcome.expected_wear}`}
                  className="flex items-center gap-related rounded-lg border border-zinc-800 bg-zinc-900/60 px-item py-item-y text-sm"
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
                    <div className="mt-bound text-xs text-zinc-400">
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
    <div className="flex flex-col justify-between rounded-xl border border-zinc-800 bg-zinc-900 p-item">
      <div className="text-xs text-zinc-400">{label}</div>
      <div className="mt-bound text-base font-semibold sm:text-lg">{children}</div>
    </div>
  );
}
