'use client';

import { type ReactNode, useEffect, useState } from 'react';
import { ScrambleText } from './ScrambleText';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type {
  FloatMode,
  RequestedWearInfo,
  TradeupCombo,
  TradeupConcreteInput,
  TradeupFinderResult,
  TradeupOutcomeEvaluation,
  TradeupSort,
} from '@/lib/tradeup/types';

function formatPrice(cents: number | null): string {
  if (cents == null) return '-';
  const sign = cents < 0 ? '-' : '';
  return `${sign}$${(Math.abs(cents) / 100).toFixed(2)}`;
}

function formatSigned(cents: number): string {
  return `${cents >= 0 ? '+' : ''}${formatPrice(cents)}`;
}

const WEAR_OPTIONS = ['Factory New', 'Minimal Wear', 'Field-Tested', 'Well-Worn', 'Battle-Scarred', 'Vanilla'];

const SORT_LABEL: Record<TradeupSort, string> = {
  cost_per_hit: 'Cheapest per hit',
  ev: 'Best EV',
};

// "StatTrak™ M4A4 | Bullet Rain (Battle-Scarred)"
function describeVariant(skinName: string, wear: string, isStatTrak: boolean): string {
  const name = isStatTrak ? skinName.replace(/^(★ )?/, '$1StatTrak™ ') : skinName;
  return wear === 'Vanilla' ? name : `${name} (${wear})`;
}

function withStatTrak(skinName: string, isStatTrak: boolean): string {
  return isStatTrak ? skinName.replace(/^(★ )?/, '$1StatTrak™ ') : skinName;
}

function formatRange(range: [number, number], digits = 3): string {
  return `${range[0].toFixed(digits)}–${range[1].toFixed(digits)}`;
}

// What the requested wear demands of the inputs, in terms the float editor can act on.
function describeRequirement(info: RequestedWearInfo, wear: string): string {
  if (!info.avg_normalized_range) {
    return `${wear} is outside this skin’s float range.`;
  }
  if (!info.output_float_range) return '';
  return `Required normalized average: ${formatRange(info.avg_normalized_range)}. Output float: ${formatRange(info.output_float_range)}.`;
}

function pluralize(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

// "2 outcomes have no active listing and 1 outcome has no recorded sales (counted as $0)"
function describeSkew(unlisted: number, unpriced: number): string {
  const parts: string[] = [];
  if (unlisted > 0) parts.push(`${pluralize(unlisted, 'outcome')} ${unlisted === 1 ? 'has' : 'have'} no active listing`);
  if (unpriced > 0) parts.push(`${pluralize(unpriced, 'outcome')} ${unpriced === 1 ? 'has' : 'have'} no recorded sales (counted as $0)`);
  return parts.join(' and ');
}

// A last sale this old means the "last 5 sold" figure may not reflect today's market.
const OLD_SALE_DAYS = 30;

function saleAge(iso: string | null): { days: number; label: string } | null {
  if (!iso) return null;
  const time = new Date(iso).getTime();
  if (Number.isNaN(time)) return null;
  const days = Math.floor((Date.now() - time) / 86_400_000);
  const label = new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  return { days, label };
}

export default function TradeupResults({
  skinId,
  skinName,
  hasStatTrak,
  availableWears,
  listedWears,
  notice,
}: {
  skinId: string;
  skinName: string;
  hasStatTrak: boolean;
  availableWears: string[];
  listedWears: { normal: string[]; stattrak: string[] };
  notice?: ReactNode;
}) {
  const [wear, setWear] = useState(() => {
    return WEAR_OPTIONS.find((w) => availableWears.includes(w)) ?? availableWears[0] ?? 'Factory New';
  });
  const [isStatTrak, setIsStatTrak] = useState(false);
  const [sort, setSort] = useState<TradeupSort>('cost_per_hit');
  const [floatMode, setFloatMode] = useState<FloatMode>('wear');
  const [result, setResult] = useState<TradeupFinderResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Does the requested target variant have an active listing? The API answer is fresher, so
  // prefer it whenever it was computed for the current wear/StatTrak selection.
  const selectionMatchesResult =
    result != null &&
    result.target.wear === wear &&
    result.target.is_stattrak === isStatTrak &&
    result.sort === sort &&
    result.float_mode === floatMode;
  const targetWearListed =
    result != null && result.target.wear === wear && result.target.is_stattrak === isStatTrak
      ? result.target.has_active_listing
      : (isStatTrak ? listedWears.stattrak : listedWears.normal).includes(wear);

  async function fetchTradeups(floats: FloatMode = floatMode) {
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const params = new URLSearchParams({
        skin_id: skinId,
        wear,
        stattrak: isStatTrak.toString(),
        sort,
        floats,
      });
      const res = await fetch(`/api/tradeup/best?${params}`);
      const data = await res.json();
      if (data.error) {
        setError(data.error);
      } else {
        setResult(data);
      }
    } catch {
      setError('Failed to fetch tradeup data');
    } finally {
      setLoading(false);
    }
  }

  const anyFloat = result?.tradeups.filter((combo) => combo.float_fit === 'any') ?? [];
  const specific = result?.tradeups.filter((combo) => combo.float_fit === 'specific') ?? [];
  const misses = result?.tradeups.filter((combo) => combo.float_fit === 'miss') ?? [];

  return (
    <div className="flex flex-col gap-section">
      <div className="flex flex-col gap-group">
        {notice}
        <div>
          <div className="grid items-end gap-sibling sm:grid-cols-2 lg:flex">
            <div className="grid flex-1 gap-related">
              <label htmlFor="wear" className="text-sm text-zinc-300">Target wear</label>
              <Select value={wear} onValueChange={setWear}>
                <SelectTrigger id="wear" className="w-full border-zinc-700 text-white data-[size=default]:h-11">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent position="item-aligned">
                  {WEAR_OPTIONS.filter((option) => availableWears.includes(option)).map((option) => (
                    <SelectItem key={option} value={option}>{option === 'Vanilla' ? 'Vanilla (no exterior)' : option}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid flex-1 gap-related">
              <label htmlFor="sort" className="text-sm text-zinc-300">Rank by</label>
              <Select value={sort} onValueChange={(value) => setSort(value as TradeupSort)}>
                <SelectTrigger id="sort" className="w-full border-zinc-700 text-white data-[size=default]:h-11">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent position="item-aligned">
                  <SelectItem value="cost_per_hit">{SORT_LABEL.cost_per_hit}</SelectItem>
                  <SelectItem value="ev">{SORT_LABEL.ev}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {hasStatTrak && (
              <button
                onClick={() => setIsStatTrak(!isStatTrak)}
                aria-pressed={isStatTrak}
                className={`h-11 w-full rounded-lg border text-sm transition-colors lg:w-28 ${
                  isStatTrak
                    ? 'bg-orange-500/20 border-orange-500 text-orange-400'
                    : 'bg-zinc-800 border-zinc-700 text-zinc-400 hover:border-zinc-500'
                }`}
              >
                StatTrak {isStatTrak ? 'on' : 'off'}
              </button>
            )}

            <button
              onClick={() => setFloatMode(floatMode === 'specific' ? 'wear' : 'specific')}
              aria-pressed={floatMode === 'specific'}
              title="Also show tradeups that only work if you pick inputs by float"
              className={`h-11 w-full rounded-lg border text-sm transition-colors lg:w-40 ${
                floatMode === 'specific'
                  ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                  : 'bg-zinc-800 border-zinc-700 text-zinc-400 hover:border-zinc-500'
              }`}
            >
              Specific floats {floatMode === 'specific' ? 'on' : 'off'}
            </button>

            <button
              onClick={() => fetchTradeups()}
              disabled={loading}
              className={`primary-action lg:w-36 ${hasStatTrak ? 'sm:col-span-2' : ''}`}
            >
              {loading ? 'Finding…' : 'Find tradeups'}
            </button>
          </div>

          <details className="text-sm leading-6 text-zinc-400">
            <summary className="py-item-y">Estimates exclude Steam fees</summary>
            <p className="max-w-prose">
              Tradeups work with any float in the listed wears unless specific floats are on; then the lowest listing may not qualify. Outcomes average the last five sales for that wear.
            </p>
          </details>
        </div>

        {!targetWearListed && !error && (
          <div className="rounded border border-red-500/40 bg-red-500/10 px-item py-item-y text-sm text-red-400">
            <span className="font-medium">
              No listing for {describeVariant(skinName, wear, isStatTrak)}.
            </span>{' '}
            Past sales only.
          </div>
        )}

        {error && (
          <div role="alert" className="text-red-400 text-sm bg-red-500/10 border border-red-500/20 rounded px-item py-item-y">
            {error}
          </div>
        )}
      </div>

      {result && (
        <div className="flex flex-col gap-group">
          <div className="text-sm text-zinc-300">
            <span className="font-medium text-white">{describeVariant(result.target.skin_name, result.target.wear, result.target.is_stattrak)}</span>
            {!selectionMatchesResult && (
              <span className="ml-related text-amber-400">
                Selection changed. Run the search again.
              </span>
            )}
          </div>

          {result.tradeups.length > 0 && !result.requested_wear.reachable && (
            <div className="rounded border border-amber-500/40 bg-amber-500/10 px-item py-item-y text-sm text-amber-400">
              Listed inputs can’t produce {result.target.wear}. {describeRequirement(result.requested_wear, result.target.wear)}
            </div>
          )}

          {result.float_mode === 'specific' && result.requested_wear.reachable && !result.requested_wear.any_float_option && (
            <div className="rounded border border-amber-500/40 bg-amber-500/10 px-item py-item-y text-sm text-amber-400">
              {describeRequirement(result.requested_wear, result.target.wear)} Qualifying inputs may cost more.
            </div>
          )}

          {result.tradeups.length > 0 && result.tradeups.every((combo) => combo.has_unlisted_outcomes) && (
            <div className="rounded border border-red-500/40 bg-red-500/10 px-item py-item-y text-sm text-red-400">
              All contracts include unlisted outcomes. EV may be inaccurate.
            </div>
          )}

          {result.tradeups.length === 0 && result.requested_wear.specific_float_option ? (
            <div className="rounded border border-amber-500/40 bg-amber-500/10 p-item text-sm text-amber-400">
              <p>No mix of listed wears guarantees {result.target.wear}. It only works with specific input floats.</p>
              <button
                onClick={() => {
                  setFloatMode('specific');
                  fetchTradeups('specific');
                }}
                disabled={loading}
                className="secondary-action mt-sibling"
              >
                Show specific-float tradeups
              </button>
            </div>
          ) : result.tradeups.length === 0 ? (
            <p className="text-zinc-400 text-sm">
              No matching tradeups.
            </p>
          ) : (
            <div className="flex flex-col gap-section">
              {anyFloat.length > 0 && (
                <ComboSection
                  title="Any float within the listed wear"
                  note={null}
                  combos={anyFloat}
                  result={result}
                  skinId={skinId}
                />
              )}
              {specific.length > 0 && (
                <ComboSection
                  title="Specific floats required"
                  note="Check floats before buying. Very narrow ranges are excluded."
                  combos={specific}
                  result={result}
                  skinId={skinId}
                />
              )}
              {misses.length > 0 && (
                <ComboSection
                  title="Closest wear first, not ranked by value"
                  note={null}
                  combos={misses}
                  result={result}
                  skinId={skinId}
                />
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function ComboSection({
  title,
  note,
  combos,
  result,
  skinId,
}: {
  title: string;
  note: string | null;
  combos: TradeupCombo[];
  result: TradeupFinderResult;
  skinId: string;
}) {
  return (
    <section className="space-y-group">
      <div>
        <h3 className="text-sm font-semibold text-white">{title}</h3>
        {note && <p className="text-xs text-zinc-400 mt-bound">{note}</p>}
      </div>
      {combos.map((combo) => (
        <TradeupCard
          key={combo.rank}
          combo={combo}
          skinId={skinId}
          targetWear={result.target.wear}
          isStatTrak={result.target.is_stattrak}
        />
      ))}
    </section>
  );
}

function TradeupCard({
  combo,
  skinId,
  targetWear,
  isStatTrak,
}: {
  combo: TradeupCombo;
  skinId: string;
  targetWear: string;
  isStatTrak: boolean;
}) {
  const [expanded, setExpanded] = useState(combo.rank === 1);
  const [showEvTooltip, setShowEvTooltip] = useState(false);
  const [workingCombo, setWorkingCombo] = useState(combo);
  const [floatInputs, setFloatInputs] = useState(() => combo.concrete_inputs.map((input) => input.input_float.toFixed(5)));
  const [evaluationError, setEvaluationError] = useState<string | null>(null);
  const [evaluating, setEvaluating] = useState(false);
  const [floatEditorOpen, setFloatEditorOpen] = useState(combo.float_fit !== 'any');
  const evPositive = workingCombo.ev_cents >= 0;
  const targetExpectedWear = workingCombo.all_outcomes.find((o) => o.is_target)?.expected_wear ?? 'a different wear';
  const unlistedOutcomeCount = workingCombo.all_outcomes.filter((o) => o.unlisted_wears.length > 0).length;
  const unpricedOutcomeCount = workingCombo.all_outcomes.filter((o) => o.unpriced_wears.length > 0).length;
  const evSkewed = unlistedOutcomeCount > 0 || unpricedOutcomeCount > 0;
  const evVaries = workingCombo.ev_range_cents[0] !== workingCombo.ev_range_cents[1];
  const lands = workingCombo.target_matches_requested_wear;
  const exact = workingCombo.float_source === 'exact';

  useEffect(() => {
    setWorkingCombo(combo);
    setFloatInputs(combo.concrete_inputs.map((input) => input.input_float.toFixed(5)));
    setEvaluationError(null);
  }, [combo]);

  function updateFloatValue(index: number, value: string) {
    setFloatInputs((current) => current.map((entry, entryIndex) => (entryIndex === index ? value : entry)));
  }

  async function recalculateWithExactFloats() {
    const parsedFloats = floatInputs.map((value) => Number.parseFloat(value));
    if (parsedFloats.some((value) => !Number.isFinite(value))) {
      setEvaluationError('Enter a valid float for every input slot.');
      return;
    }

    setEvaluating(true);
    setEvaluationError(null);

    try {
      const res = await fetch('/api/tradeup/evaluate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          skin_id: skinId,
          wear: targetWear,
          stattrak: isStatTrak,
          inputs: workingCombo.concrete_inputs.map((input, index) => ({
            skin_id: input.skin_id,
            collection_id: input.collection_id,
            market_hash_name: input.market_hash_name,
            input_float: parsedFloats[index],
          })),
        }),
      });
      const data = await res.json();
      if (data.error) {
        setEvaluationError(data.error);
        return;
      }

      setWorkingCombo({ ...data, rank: combo.rank });
      setFloatInputs(data.concrete_inputs.map((input: TradeupConcreteInput) => input.input_float.toFixed(5)));
    } catch {
      setEvaluationError('Failed to evaluate exact floats.');
    } finally {
      setEvaluating(false);
    }
  }

  function resetFloatEditor() {
    setWorkingCombo(combo);
    setFloatInputs(combo.concrete_inputs.map((input) => input.input_float.toFixed(5)));
    setEvaluationError(null);
  }

  return (
    <div className="bg-zinc-800/50 border border-zinc-700 rounded-lg overflow-hidden">
      <button
        onClick={() => setExpanded(!expanded)}
        className="flex w-full flex-col gap-related px-card py-item text-left transition-colors hover:bg-zinc-800 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="flex items-center gap-sibling">
          <span className="text-zinc-400 text-sm font-mono">#{combo.rank}</span>
          <div>
            {lands ? (
              <>
                <span className="text-white font-medium">
                  <ScrambleText text={`${formatPrice(workingCombo.cost_per_attempt_cents)} per hit`} />
                </span>
                <span className="text-zinc-400 text-sm ml-related">
                  <ScrambleText text={`${(workingCombo.probability * 100).toFixed(1)}%`} /> chance
                </span>
                {workingCombo.requires_specific_floats && (
                  <span className="tag ml-related uppercase bg-amber-500/15 text-amber-400 align-middle">
                    float restricted
                  </span>
                )}
              </>
            ) : (
              <>
                <span className="text-amber-400 font-medium">
                  <ScrambleText text={`${targetExpectedWear}, not ${targetWear}`} />
                </span>
                <span className="text-zinc-400 text-sm ml-related">
                  <ScrambleText text={`${(workingCombo.target_skin_probability * 100).toFixed(1)}%`} /> skin chance
                </span>
              </>
            )}
          </div>
        </div>
        <div className="flex w-full shrink-0 items-center justify-between gap-sibling sm:w-auto">
          <span
            className={`text-sm font-medium relative ${evPositive ? 'text-green-400' : 'text-red-400'}`}
            onMouseEnter={() => (evSkewed || evVaries) && setShowEvTooltip(true)}
            onMouseLeave={() => setShowEvTooltip(false)}
          >
            EV: <ScrambleText text={formatSigned(workingCombo.ev_cents)} />
            {evSkewed && <span className="text-red-400">*</span>}
            {showEvTooltip && (
              <span className="absolute top-full right-0 mt-related w-max max-w-xs px-item py-item-y text-xs text-zinc-200 bg-zinc-900 border border-zinc-600 rounded-lg shadow-lg z-50 font-normal text-left pointer-events-none">
                {evVaries && (
                  <span className="block">
                    Depends on the input floats: between {formatSigned(workingCombo.ev_range_cents[0])} and {formatSigned(workingCombo.ev_range_cents[1])}.
                  </span>
                )}
                {evSkewed && <span className="block">EV may be skewed: {describeSkew(unlistedOutcomeCount, unpricedOutcomeCount)}.</span>}
              </span>
            )}
          </span>
          <span className="text-zinc-500 text-sm">
            {expanded ? '▲' : '▼'}
          </span>
        </div>
      </button>

      {expanded && (
        <div className="flex flex-col gap-group border-t border-zinc-700/50 p-card">
          {!lands && !exact && (
            <div className="text-sm text-amber-400 bg-amber-500/10 border border-amber-500/20 rounded px-item py-item-y">
              Available normalized average: {formatRange(workingCombo.possible_avg_normalized)}.
            </div>
          )}
          {lands && workingCombo.requires_specific_floats && workingCombo.required_avg_normalized && (
            <div className="text-sm text-amber-400 bg-amber-500/10 border border-amber-500/20 rounded px-item py-item-y">
              {targetWear} requires a normalized average of {formatRange(workingCombo.required_avg_normalized)}
              {' '}({Math.round(workingCombo.float_tolerance * 100)}% of the available range).
            </div>
          )}
          <div>
            <h4 className="text-xs uppercase tracking-wider text-zinc-400 mb-related">
              Inputs - <ScrambleText text={formatPrice(workingCombo.total_cost_cents)} /> total
            </h4>
            <div>
              {workingCombo.inputs.map((input, index) => (
                <div key={`${input.market_hash_name}:${input.collection_id}:${index}`} className="flex flex-wrap items-center gap-x-related gap-y-bound border-b border-white/10 py-item-y text-sm first:pt-0 last:border-b-0 last:pb-0">
                  {input.image_url && (
                    <img src={input.image_url} alt={input.skin_name} className="w-10 h-7 object-contain flex-shrink-0" />
                  )}
                  <span className="text-zinc-300">
                    <ScrambleText text={`${input.quantity}x ${withStatTrak(input.skin_name, isStatTrak)}`} />
                  </span>
                  <span className="text-zinc-400 text-xs">(<ScrambleText text={input.wear_name} />)</span>
                  {input.is_souvenir && (
                    <span className="tag uppercase bg-yellow-500/20 text-yellow-400">
                      souvenir
                    </span>
                  )}
                  <span className="hidden sm:inline text-zinc-500 text-xs truncate min-w-0">{input.collection_name}</span>
                  {input.cannot_produce_target && (
                    <span
                      className="tag uppercase bg-amber-500/15 text-amber-400 flex-shrink-0"
                      title="This collection lowers the target chance and adds other outcomes."
                    >
                      cannot roll target
                    </span>
                  )}
                  <span className="ml-auto text-zinc-400">
                    <ScrambleText text={`${formatPrice(input.price_cents)} ea`} />
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-zinc-900/40 border border-zinc-700 rounded-lg">
            <button
              onClick={() => setFloatEditorOpen((o) => !o)}
              className="w-full flex items-center justify-between gap-sibling p-item text-left"
            >
              <div>
                <h4 className="text-xs uppercase tracking-wider text-zinc-400">Exact Float Inputs</h4>
              </div>
              <div className="flex items-center gap-related">
                <span className="text-xs text-zinc-400">
                  {exact ? 'exact floats' : workingCombo.float_fit === 'any' ? 'any float works' : 'suggested floats'}
                </span>
                <svg
                  className={`w-4 h-4 text-zinc-500 transition-transform ${floatEditorOpen ? 'rotate-180' : ''}`}
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                </svg>
              </div>
            </button>

            {floatEditorOpen && (
            <div className="flex flex-col gap-sibling px-item pb-item">
            <p className="text-xs text-zinc-400">
              Enter each item’s float to update wear and pricing.
            </p>

            <div className="grid grid-cols-1 gap-related md:grid-cols-2">
              {workingCombo.concrete_inputs.map((input, index) => (
                <label
                  key={`${input.slot}:${input.market_hash_name}`}
                  className="flex flex-wrap items-center gap-related rounded border border-zinc-700 bg-zinc-800/50 sm:flex-nowrap px-item py-item-y"
                >
                  <span className="text-xs text-zinc-400 w-6">#{input.slot}</span>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm text-zinc-300 truncate">{withStatTrak(input.skin_name, isStatTrak)}</div>
                    <div className="mt-bound text-xs text-zinc-400">
                      {input.is_souvenir ? 'Souvenir · ' : ''}{input.wear_name} · floats {input.wear_float_range[0].toFixed(2)}-{input.wear_float_range[1].toFixed(2)}
                    </div>
                  </div>
                  <input
                    type="number"
                    min={input.min_float}
                    max={input.max_float}
                    step="0.00001"
                    value={floatInputs[index] ?? ''}
                    onChange={(e) => updateFloatValue(index, e.target.value)}
                    className="h-11 w-full rounded border border-zinc-600 sm:w-28 bg-zinc-900 px-control text-base text-white focus:border-violet-300 focus:outline-none"
                  />
                </label>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-sibling">
              <button
                onClick={recalculateWithExactFloats}
                disabled={evaluating}
                className="primary-action"
              >
                {evaluating ? 'Recalculating…' : 'Recalculate'}
              </button>
              <button
                onClick={resetFloatEditor}
                disabled={evaluating}
                className="secondary-action"
              >
                Reset
              </button>
            </div>

            {evaluationError && (
              <div className="text-sm text-red-400">
                {evaluationError}
              </div>
            )}

            {exact && !lands && (
              <div className="text-sm text-amber-400">
                These floats give a 0% chance of {targetWear}.
              </div>
            )}
            </div>
            )}
          </div>

          <div className="space-y-sibling">
            <div className="space-y-bound">
              <h4 className="text-xs uppercase tracking-wider text-zinc-400">
                Possible Outcomes
                <span className="ml-related normal-case tracking-normal text-zinc-400">
                  (at avg normalized float {workingCombo.avg_normalized_float.toFixed(4)})
                </span>
              </h4>
              <p className="text-xs text-zinc-500">
                Average of last five sales.
                {evVaries && ` EV by float: ${formatSigned(workingCombo.ev_range_cents[0])} to ${formatSigned(workingCombo.ev_range_cents[1])}.`}
              </p>
              {evSkewed && (
                <p className="text-xs text-red-400">
                  {describeSkew(unlistedOutcomeCount, unpricedOutcomeCount)}. EV may be inaccurate.
                </p>
              )}
            </div>
            <div className="space-y-sibling">
              {workingCombo.all_outcomes.map((outcome, index) => (
                <OutcomeRow key={`${outcome.skin_id}:${index}`} outcome={outcome} isStatTrak={isStatTrak} />
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function OutcomeRow({ outcome, isStatTrak }: { outcome: TradeupOutcomeEvaluation; isStatTrak: boolean }) {
  const otherWears = outcome.possible_wears.filter((wear) => wear !== outcome.expected_wear);
  const otherUnlisted = outcome.unlisted_wears.filter((wear) => wear !== outcome.expected_wear);
  const sale = outcome.price_cents != null ? saleAge(outcome.last_sale_at) : null;

  return (
    <div className="flex items-center gap-related text-sm">
      {outcome.image_url && (
        <img src={outcome.image_url} alt={outcome.skin_name} className="w-10 h-7 object-contain flex-shrink-0" />
      )}
      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-x-related gap-y-bound">
          <span className={outcome.is_target ? 'text-green-400 font-medium' : 'text-zinc-300'}>
            <ScrambleText text={withStatTrak(outcome.skin_name, isStatTrak)} />
          </span>
          <span className="tag text-zinc-300 bg-zinc-700/50">
            <ScrambleText text={outcome.expected_wear} />
          </span>
          {otherWears.length > 0 && (
            <span
              className="tag text-amber-300 bg-amber-500/10"
              title="This outcome changes wear within the floats that still land your request, so its price depends on the input floats."
            >
              or {otherWears.join(' / ')} depending on floats
            </span>
          )}
          {outcome.is_target && (
            <span className="tag uppercase bg-green-500/20 text-green-400">
              target
            </span>
          )}
          {!outcome.has_active_listing && (
            <span className="tag uppercase bg-red-500/15 text-red-400">
              no listing
            </span>
          )}
          {otherUnlisted.length > 0 && (
            <span className="tag uppercase bg-red-500/15 text-red-400">
              no listing in {otherUnlisted.join(' / ')}
            </span>
          )}
          {outcome.price_cents == null && (
            <span className="tag uppercase bg-red-500/15 text-red-400">
              no sales data
            </span>
          )}
          {sale && sale.days > OLD_SALE_DAYS && (
            <span
              className="tag uppercase bg-amber-500/10 text-amber-300"
              title="The most recent recorded sale is old, so this price may not reflect today's market."
            >
              last sold {sale.label}
            </span>
          )}
        </div>
        <div className="flex items-center gap-related mt-bound">
          <div className="flex-1 h-1 bg-zinc-700 rounded-full overflow-hidden max-w-32">
            <div
              className={`h-full rounded-full ${outcome.is_target ? 'bg-green-500' : 'bg-zinc-500'}`}
              style={{ width: `${outcome.probability * 100}%` }}
            />
          </div>
          <span className="text-xs text-zinc-400 w-12 text-right">
            <ScrambleText text={`${(outcome.probability * 100).toFixed(1)}%`} />
          </span>
          <span className="text-xs text-zinc-400 w-16 text-right">
            {outcome.expected_wear === 'Vanilla' ? '' : outcome.expected_float.toFixed(4)}
          </span>
        </div>
      </div>
      <span className="ml-auto flex-shrink-0 text-zinc-400">
        <ScrambleText text={formatPrice(outcome.price_cents)} />
      </span>
    </div>
  );
}
