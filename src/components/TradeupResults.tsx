'use client';

import { type ReactNode, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight } from '@keyline-icons/react/sharp/icons/arrow-up-right';
import { ChevronDown } from '@keyline-icons/react/sharp/icons/chevron-down';
import { LoaderCircle } from '@keyline-icons/react/sharp/icons/loader-circle';
import Notice from '@/components/Notice';
import OutcomeStrip from '@/components/OutcomeStrip';
import Price from '@/components/Price';
import SkinImage from '@/components/SkinImage';
import { SwitchField } from '@/components/ui/switch';
import { Segment, SegmentedControl } from '@/components/ui/toggle-group';
import { Skeleton } from '@/components/ui/skeleton';
import type { Currency } from '@/lib/currency';
import { useCurrency } from '@/lib/currency-store';
import { formatChance, formatFloatRange, formatPrice, pluralize, steamListingUrl } from '@/lib/format';
import { SLOW_SALES_PER_MONTH } from '@/lib/market/pace';
import { WEAR_ORDER, shortWear } from '@/lib/skin-display';
import { skinHref } from '@/lib/slug';
import { buildHref } from '@/lib/tradeup/build-url';
import type {
  FloatMode,
  RequestedWearInfo,
  TradeupCombo,
  TradeupConcreteInput,
  TradeupFinderResult,
  TradeupOutcomeEvaluation,
  TradeupSort,
} from '@/lib/tradeup/types';

function withStatTrak(skinName: string, isStatTrak: boolean): string {
  return isStatTrak ? skinName.replace(/^(★ )?/, '$1StatTrak™ ') : skinName;
}

// "StatTrak™ M4A4 | Bullet Rain (Battle-Scarred)"
function describeVariant(skinName: string, wear: string, isStatTrak: boolean): string {
  const name = withStatTrak(skinName, isStatTrak);
  return wear === 'Vanilla' ? name : `${name} (${wear})`;
}

// What the requested wear demands of the inputs, in terms the float editor can act on.
function describeRequirement(info: RequestedWearInfo, wear: string): string {
  if (!info.avg_normalized_range) return `${wear} is outside this skin’s float range.`;
  if (!info.output_float_range) return '';
  return `It takes a normalized average of ${formatFloatRange(info.avg_normalized_range)}, which gives a float of ${formatFloatRange(info.output_float_range)}.`;
}

// "2 outcomes have no active listing and 1 outcome has no recorded sales (counted as $0)"
function describeSkew(unlisted: number, unpriced: number, currency: Currency): string {
  const parts: string[] = [];
  if (unlisted > 0) parts.push(`${pluralize(unlisted, 'outcome')} ${unlisted === 1 ? 'has' : 'have'} no active listing`);
  if (unpriced > 0) parts.push(`${pluralize(unpriced, 'outcome')} ${unpriced === 1 ? 'has' : 'have'} no recorded sales (counted as ${formatPrice(0, currency, 'short')})`);
  return parts.join(' and ');
}

// A last sale this old means the usual price may not reflect today's market.
const OLD_SALE_DAYS = 30;

function saleAge(iso: string | null): { days: number; label: string } | null {
  if (!iso) return null;
  const time = new Date(iso).getTime();
  if (Number.isNaN(time)) return null;
  const days = Math.floor((Date.now() - time) / 86_400_000);
  const label = new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  return { days, label };
}

interface Selection {
  wear: string;
  isStatTrak: boolean;
  sort: TradeupSort;
  floatMode: FloatMode;
}

function toParams({ wear, isStatTrak, sort, floatMode }: Selection): URLSearchParams {
  return new URLSearchParams({ wear, stattrak: String(isStatTrak), sort, floats: floatMode });
}

interface Answer {
  key: string;
  result: TradeupFinderResult | null;
  error: string | null;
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
  const wears = WEAR_ORDER.filter((option) => availableWears.includes(option));
  const [selection, setSelection] = useState<Selection>({
    wear: wears[0] ?? 'Factory New',
    isStatTrak: false,
    sort: 'cost_per_hit',
    floatMode: 'wear',
  });
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  // Set once the section comes near the screen, so a price check alone costs no search.
  const [wanted, setWanted] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const { wear, isStatTrak, sort, floatMode } = selection;
  const key = toParams(selection).toString();
  const isLoading = answer?.key !== key;
  // The last answer stays readable, dimmed, until the next one replaces it.
  const result = answer?.result ?? null;
  const error = isLoading ? null : answer?.error;

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      // A shared link carries its selection. The page itself is cached for
      // everyone, so the address is only read here, in the browser.
      const params = new URLSearchParams(window.location.search);
      setSelection((current) => ({
        wear: availableWears.includes(params.get('wear') ?? '') ? params.get('wear')! : current.wear,
        isStatTrak: hasStatTrak && params.get('stattrak') === 'true',
        sort: params.get('sort') === 'ev' ? 'ev' : 'cost_per_hit',
        floatMode: params.get('floats') === 'specific' ? 'specific' : 'wear',
      }));
      setWanted(true);
    }, { rootMargin: '300px' });
    observer.observe(root);
    return () => observer.disconnect();
  }, [availableWears, hasStatTrak]);

  useEffect(() => {
    if (!wanted) return;
    const controller = new AbortController();
    (async () => {
      let next: Answer;
      try {
        const res = await fetch(`/api/tradeup/best?skin_id=${encodeURIComponent(skinId)}&${key}`, { signal: controller.signal });
        const data = await res.json();
        next = data.error ? { key, result: null, error: data.error } : { key, result: data, error: null };
      } catch {
        next = { key, result: null, error: 'The trade up search didn’t respond.' };
      }
      if (!controller.signal.aborted) setAnswer(next);
    })();
    return () => controller.abort();
  }, [wanted, skinId, key, retryCount]);

  function change(patch: Partial<Selection>) {
    const next = { ...selection, ...patch };
    setSelection(next);
    window.history.replaceState(null, '', `${window.location.pathname}?${toParams(next)}`);
  }

  // Does the requested target variant have an active listing? The API answer is fresher, so
  // prefer it whenever it was computed for the current wear/StatTrak selection.
  const targetWearListed =
    result != null && result.target.wear === wear && result.target.is_stattrak === isStatTrak
      ? result.target.has_active_listing
      : (isStatTrak ? listedWears.stattrak : listedWears.normal).includes(wear);

  return (
    <div ref={rootRef} className="space-y-group">
      <div className="flex flex-wrap items-end gap-x-section gap-y-group">
        <SegmentedControl label="Wear you want" value={wear} onValueChange={(value) => change({ wear: value })} className="max-sm:w-full">
          {wears.map((option) => (
            <Segment key={option} value={option} aria-label={option} className="max-lg:px-related">
              <span className="lg:hidden">{shortWear(option)}</span>
              <span className="max-lg:hidden">{option}</span>
            </Segment>
          ))}
        </SegmentedControl>
        <SegmentedControl label="Rank by" value={sort} onValueChange={(value) => change({ sort: value as TradeupSort })} className="max-sm:w-full">
          <Segment value="cost_per_hit">Cost per hit</Segment>
          <Segment value="ev">Expected value</Segment>
        </SegmentedControl>
        <div className="flex flex-wrap gap-x-section">
          {hasStatTrak && (
            <SwitchField checked={isStatTrak} onCheckedChange={(checked) => change({ isStatTrak: checked })}>StatTrak</SwitchField>
          )}
          <SwitchField checked={floatMode === 'specific'} onCheckedChange={(checked) => change({ floatMode: checked ? 'specific' : 'wear' })}>
            Include specific floats
          </SwitchField>
        </div>
      </div>

      {notice}
      {!targetWearListed && !error && (
        <Notice><p>No one is selling {describeVariant(skinName, wear, isStatTrak)} right now. Its value comes from past sales.</p></Notice>
      )}

      {error ? (
        <div role="alert" className="flex flex-wrap items-center gap-x-related text-sm text-red-300">
          {error}
          <button type="button" onClick={() => { setAnswer(null); setRetryCount((count) => count + 1); }} className="text-action min-h-11">Search again</button>
        </div>
      ) : !result ? (
        <div role="status" className="space-y-related border-t border-white/10 pt-group">
          <span className="sr-only">Finding trade ups…</span>
          {/* As tall as rows with two inputs. Results that grow the page would push the footer
              away from someone already at the bottom; results that shrink it do not. */}
          {Array.from({ length: 5 }, (_, index) => <Skeleton key={index} className="h-44 w-full lg:h-28" />)}
        </div>
      ) : (
        <div aria-busy={isLoading} className={`transition-opacity duration-150 ${isLoading ? 'opacity-50' : ''}`}>
          <Results
            result={result}
            skinId={skinId}
            onShowSpecific={() => change({ floatMode: 'specific' })}
          />
        </div>
      )}

      <details className="text-sm leading-6 text-zinc-300">
        <summary className="flex min-h-11 items-center gap-related font-medium text-zinc-200 hover:text-white">
          <ChevronDown className="chevron size-4 text-zinc-400" />
          How these figures are worked out
        </summary>
        <div className="max-w-prose space-y-related pb-item">
          <p>Cost per hit is the contract cost divided by the chance of getting this skin in the wear you want: what one success costs on average.</p>
          <p>Expected value is what you keep on average after selling the result, minus the cost. Steam takes about 13% of every sale. Each outcome is priced at the middle of up to 15 recent sales in that wear.</p>
          <p>Cost adds up the price of each copy you’d buy where we’ve read Steam’s listings one by one. Where it says estimate, it assumes every copy costs the lowest price, so expect to pay more.</p>
          <p>Contracts work with any float in the listed wears unless you include specific floats. With those, the cheapest listing may not qualify.</p>
        </div>
      </details>
    </div>
  );
}

function Results({ result, skinId, onShowSpecific }: {
  result: TradeupFinderResult;
  skinId: string;
  onShowSpecific: () => void;
}) {
  const { tradeups, target, requested_wear: requested } = result;

  if (tradeups.length === 0) {
    return requested.specific_float_option ? (
      <div className="flex flex-wrap items-center justify-between gap-group border-t border-white/10 pt-group text-base text-zinc-200">
        <p className="max-w-prose">No mix of listed wears always gives {target.wear}. You can still get it by picking inputs by float.</p>
        <button type="button" onClick={onShowSpecific} className="secondary-action">Include specific floats</button>
      </div>
    ) : (
      <p className="border-t border-white/10 pt-group text-base text-zinc-200">
        No contract can make this with what’s listed right now. Try another wear.
      </p>
    );
  }

  const sections = [
    { title: 'Works with any float in the listed wear', note: null, combos: tradeups.filter((combo) => combo.float_fit === 'any') },
    { title: 'Needs specific floats', note: 'Check each item’s float before buying. Very narrow ranges are left out.', combos: tradeups.filter((combo) => combo.float_fit === 'specific') },
    { title: `Misses ${target.wear}`, note: 'Closest wear first, not ranked by value.', combos: tradeups.filter((combo) => combo.float_fit === 'miss') },
  ].filter((section) => section.combos.length > 0);

  return (
    <div className="space-y-group">
      {!requested.reachable && (
        <Notice><p>Listed inputs can’t produce {target.wear}. {describeRequirement(requested, target.wear)}</p></Notice>
      )}
      {result.float_mode === 'specific' && requested.reachable && !requested.any_float_option && (
        <Notice><p>{describeRequirement(requested, target.wear)} Items that qualify may cost more.</p></Notice>
      )}
      {tradeups.every((combo) => combo.has_unlisted_outcomes) && (
        <Notice><p>Every contract here has an outcome nobody is selling, so expected value may be off.</p></Notice>
      )}

      {sections.map(({ title, note, combos }) => (
        <section key={title}>
          <h3 className="text-base font-medium text-white">{title}</h3>
          {note && <p className="mt-bound text-sm text-zinc-300">{note}</p>}
          <div aria-hidden className="combo-row mt-related border-y border-white/10 py-item-y text-sm text-zinc-400 max-lg:hidden">
            <span>Buy</span>
            <span>Chance to hit</span>
            <span className="text-right">Cost</span>
            <span className="text-right">Cost per hit</span>
            <span className="text-right">Expected value</span>
            <span />
          </div>
          <ol className="divide-y divide-white/10 max-lg:mt-related max-lg:border-t max-lg:border-white/10">
            {combos.map((combo) => (
              <ComboRow
                // A new search or selection starts every row afresh.
                key={`${target.wear}:${target.is_stattrak}:${result.sort}:${result.float_mode}:${combo.rank}`}
                combo={combo}
                skinId={skinId}
                targetWear={target.wear}
                isStatTrak={target.is_stattrak}
              />
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}

function ComboRow({ combo, skinId, targetWear, isStatTrak }: {
  combo: TradeupCombo;
  skinId: string;
  targetWear: string;
  isStatTrak: boolean;
}) {
  // Starts as the contract that was found; exact floats replace it.
  const [current, setCurrent] = useState(combo);
  const lands = current.target_matches_requested_wear;
  const targetChance = lands ? current.probability : current.target_skin_probability;
  const evColor = current.ev_cents >= 0 ? 'text-green-400' : 'text-red-400';
  const actualWear = current.all_outcomes.find((outcome) => outcome.is_target)?.expected_wear ?? 'another wear';
  const skewed = current.all_outcomes.some((outcome) => outcome.unlisted_wears.length > 0 || outcome.unpriced_wears.length > 0);

  return (
    <li>
      <details className="tabular-nums">
        <summary className="combo-row py-item hover:bg-white/5 focus-visible:-outline-offset-2">
          <span className="min-w-0 space-y-bound">
            {current.inputs.map((input, index) => (
              <span key={`${input.market_hash_name}:${input.collection_id}:${index}`} className="flex items-center gap-related">
                <SkinImage src={input.image_url} width={48} height={36} />
                <span className="min-w-0 text-sm text-white">
                  <span className="text-zinc-400">{input.quantity}×</span> {withStatTrak(input.skin_name, isStatTrak)}
                  <span className="text-zinc-300 max-sm:block"> {input.is_souvenir ? 'Souvenir ' : ''}{input.wear_name}</span>
                </span>
              </span>
            ))}
          </span>

          <span className="max-lg:order-last max-lg:col-span-full">
            <span className="flex items-center gap-related">
              <span className="w-14 shrink-0 text-sm font-medium text-white max-lg:w-20">{formatChance(targetChance)}<span aria-hidden className="font-normal text-zinc-300 lg:hidden"> to hit</span></span>
              <OutcomeStrip
                label={lands ? 'chance to hit' : 'chance of this skin in another wear'}
                segments={current.all_outcomes.map((outcome) => ({ share: outcome.probability, good: outcome.is_target }))}
              />
              <span className="min-w-32 shrink-0 text-right text-sm text-zinc-300 lg:hidden">{current.cost_checked ? 'Cost' : 'Est. cost'} <Price cents={current.total_cost_cents} /></span>
            </span>
            {!lands && <span className="mt-bound block text-sm text-amber-200">Gives {actualWear}, not {targetWear}</span>}
            {lands && current.requires_specific_floats && <span className="mt-bound block text-sm text-amber-200">Floats matter</span>}
          </span>

          <span className="text-right text-base text-zinc-200 max-lg:hidden">
            <span className="sr-only">Cost </span><Price cents={current.total_cost_cents} />
            {!current.cost_checked && <span className="block text-sm text-zinc-400">estimate</span>}
          </span>
          <span className="text-right text-base font-semibold text-white">
            <span className="sr-only">Cost per hit </span><Price cents={current.cost_per_attempt_cents} />
            <span aria-hidden className="block text-sm font-normal text-zinc-300 lg:hidden">per hit</span>
            <span className={`block text-sm font-normal lg:hidden ${evColor}`}><abbr title="Expected value" className="text-zinc-300 no-underline">EV</abbr> <Price cents={current.ev_cents} signed /></span>
            {skewed && <span className="block text-sm font-normal text-amber-200 lg:hidden">May be off</span>}
          </span>
          <span className={`text-right text-base max-lg:hidden ${evColor}`}>
            <span className="sr-only">Expected value </span><Price cents={current.ev_cents} signed />
            {skewed && <span className="block text-sm text-amber-200">May be off</span>}
          </span>
          <ChevronDown className="chevron size-5 justify-self-end text-zinc-400" />
        </summary>
        <ComboDetails
          combo={combo}
          current={current}
          onChange={setCurrent}
          skinId={skinId}
          targetWear={targetWear}
          isStatTrak={isStatTrak}
        />
      </details>
    </li>
  );
}

function ComboDetails({ combo, current, onChange, skinId, targetWear, isStatTrak }: {
  combo: TradeupCombo;
  current: TradeupCombo;
  onChange: (combo: TradeupCombo) => void;
  skinId: string;
  targetWear: string;
  isStatTrak: boolean;
}) {
  const currency = useCurrency();
  const lands = current.target_matches_requested_wear;
  const exact = current.float_source === 'exact';
  const unlisted = current.all_outcomes.filter((outcome) => outcome.unlisted_wears.length > 0).length;
  const unpriced = current.all_outcomes.filter((outcome) => outcome.unpriced_wears.length > 0).length;
  const [evLow, evHigh] = current.ev_range_cents;

  return (
    <div className="space-y-section rounded-lg bg-white/[0.03] p-card">
      {(unlisted > 0 || unpriced > 0 || (!lands && !exact) || (lands && current.requires_specific_floats)) && (
        <div className="space-y-related">
          {!lands && !exact && (
            <Notice><p>These wears give a normalized average of {formatFloatRange(current.possible_avg_normalized)}, which misses {targetWear}.</p></Notice>
          )}
          {lands && current.requires_specific_floats && current.required_avg_normalized && (
            <Notice>
              <p>
                {targetWear} needs a normalized average of {formatFloatRange(current.required_avg_normalized)}, {Math.round(current.float_tolerance * 100)}% of what these wears can give.
              </p>
            </Notice>
          )}
          {(unlisted > 0 || unpriced > 0) && <Notice><p>{describeSkew(unlisted, unpriced, currency)}, so expected value may be off.</p></Notice>}
        </div>
      )}

      <div className="grid gap-section lg:grid-cols-2">
        <div>
          <div className="flex flex-wrap items-baseline justify-between gap-x-group">
            <h4 className="text-base font-medium text-white">What to buy</h4>
            <Link href={comboHref(current, isStatTrak)} prefetch={false} className="text-action inline-flex min-h-11 items-center text-sm">Open in builder</Link>
          </div>
          <ul className="mt-related divide-y divide-white/10">
            {current.inputs.map((input, index) => (
              <li key={`${input.market_hash_name}:${input.collection_id}:${index}`} className="py-item-y text-sm">
                <a href={steamListingUrl(input.market_hash_name)} target="_blank" rel="noreferrer" className="flex items-center gap-related text-white hover:underline">
                  <SkinImage src={input.image_url} width={48} height={36} />
                  <span className="min-w-0 flex-1">
                    {input.quantity}× {withStatTrak(input.skin_name, isStatTrak)}
                    <span className="block text-zinc-400">{input.is_souvenir ? 'Souvenir ' : ''}{input.wear_name}, {input.collection_name}</span>
                  </span>
                  <span className="text-right"><Price cents={input.total_cents} />{input.quantity > 1 && <span className="block text-zinc-400">from <Price cents={input.price_cents} /></span>}</span>
                  <ArrowUpRight className="size-4 shrink-0 text-zinc-400" /><span className="sr-only">On Steam (opens in a new tab)</span>
                </a>
                {input.cannot_produce_target && (
                  <p className="mt-bound text-amber-200">A cheap filler: this collection can’t give you the skin you want.</p>
                )}
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h4 className="text-base font-medium text-white">What you can get, and keep after fees</h4>
          <ul className="mt-related divide-y divide-white/10">
            {current.all_outcomes.map((outcome, index) => (
              <OutcomeRow key={`${outcome.skin_id}:${index}`} outcome={outcome} isStatTrak={isStatTrak} />
            ))}
          </ul>
          {evLow !== evHigh && (
            <p className="mt-related text-sm text-zinc-300">
              Expected value runs from <Price cents={evLow} signed /> to <Price cents={evHigh} signed />, depending on the floats you put in.
            </p>
          )}
        </div>
      </div>

      <FloatEditor combo={combo} current={current} onChange={onChange} skinId={skinId} targetWear={targetWear} isStatTrak={isStatTrak} />
    </div>
  );
}

// Floats only travel along where they matter, so the link stays short.
function comboHref(combo: TradeupCombo, isStatTrak: boolean): string {
  const useFloats = combo.float_source === 'exact' || combo.requires_specific_floats;
  const lines = useFloats
    ? combo.concrete_inputs.map((input) => ({
        skinId: input.skin_id, wear: input.wear_name, souvenir: input.is_souvenir, quantity: 1, float: input.input_float,
      }))
    : combo.inputs.map((input) => ({
        skinId: input.skin_id, wear: input.wear_name, souvenir: input.is_souvenir, quantity: input.quantity, float: null,
      }));
  return buildHref({ statTrak: isStatTrak, lines });
}

function OutcomeRow({ outcome, isStatTrak }: { outcome: TradeupOutcomeEvaluation; isStatTrak: boolean }) {
  const otherWears = outcome.possible_wears.filter((wear) => wear !== outcome.expected_wear);
  const otherUnlisted = outcome.unlisted_wears.filter((wear) => wear !== outcome.expected_wear);
  const sale = outcome.price_cents != null ? saleAge(outcome.last_sale_at) : null;
  const isSlow = outcome.sold_30d != null && outcome.sold_30d > 0 && outcome.sold_30d < SLOW_SALES_PER_MONTH;
  const cautions = [
    otherWears.length > 0 && `Could be ${otherWears.join(' or ')}, depending on floats`,
    !outcome.has_active_listing && 'None listed',
    otherUnlisted.length > 0 && `None listed in ${otherUnlisted.join(' or ')}`,
    outcome.price_cents == null && 'No recorded sales',
    sale && sale.days > OLD_SALE_DAYS ? `Last sold ${sale.label}` : isSlow && `About ${outcome.sold_30d} sold a month`,
  ].filter((caution): caution is string => Boolean(caution));

  return (
    <li className="flex items-center gap-related py-item-y text-sm">
      <SkinImage src={outcome.image_url} width={48} height={36} />
      <div className="min-w-0 flex-1">
        <Link href={skinHref(outcome.skin_name)} prefetch={false} className="text-white hover:underline">{withStatTrak(outcome.skin_name, isStatTrak)}</Link>
        {outcome.is_target && <span className="tag ml-related bg-green-400/15 text-green-300">Your target</span>}
        <span className="block text-zinc-400">
          {outcome.expected_wear}{outcome.expected_wear === 'Vanilla' ? '' : `, float ${outcome.expected_float.toFixed(4)}`}
        </span>
        {cautions.map((caution) => <span key={caution} className="block text-amber-200">{caution}</span>)}
      </div>
      <span className="w-14 text-right text-zinc-300">{formatChance(outcome.probability)}</span>
      <span className="min-w-20 shrink-0 text-right text-white"><Price cents={outcome.net_cents} /></span>
    </li>
  );
}

const toText = (inputs: TradeupConcreteInput[]) => inputs.map((input) => input.input_float.toFixed(5));

function FloatEditor({ combo, current, onChange, skinId, targetWear, isStatTrak }: {
  combo: TradeupCombo;
  current: TradeupCombo;
  onChange: (combo: TradeupCombo) => void;
  skinId: string;
  targetWear: string;
  isStatTrak: boolean;
}) {
  const [floats, setFloats] = useState(() => toText(combo.concrete_inputs));
  const [error, setError] = useState<string | null>(null);
  const [isEvaluating, setIsEvaluating] = useState(false);
  const exact = current.float_source === 'exact';

  async function evaluate() {
    const parsed = floats.map(Number);
    const wrong = current.concrete_inputs.find((input, index) =>
      !floats[index].trim() || !Number.isFinite(parsed[index]) || parsed[index] < input.min_float || parsed[index] > input.max_float);
    if (wrong) {
      setError(`Slot ${wrong.slot} needs a float from ${wrong.min_float.toFixed(2)} to ${wrong.max_float.toFixed(2)}.`);
      document.getElementById(`float-${skinId}-${combo.rank}-${wrong.slot}`)?.focus();
      return;
    }

    setIsEvaluating(true);
    setError(null);
    try {
      const res = await fetch('/api/tradeup/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          skin_id: skinId,
          wear: targetWear,
          stattrak: isStatTrak,
          inputs: current.concrete_inputs.map((input, index) => ({
            skin_id: input.skin_id,
            collection_id: input.collection_id,
            market_hash_name: input.market_hash_name,
            input_float: parsed[index],
          })),
        }),
      });
      const data = await res.json();
      if (data.error) {
        setError(data.error);
        return;
      }
      onChange({ ...data, rank: combo.rank });
      setFloats(toText(data.concrete_inputs));
    } catch {
      setError('The calculator didn’t respond. Your floats are still here; calculate again.');
    } finally {
      setIsEvaluating(false);
    }
  }

  function reset() {
    onChange(combo);
    setFloats(toText(combo.concrete_inputs));
    setError(null);
  }

  return (
    <details open={combo.float_fit !== 'any'} className="border-t border-white/10 text-sm">
      <summary className="flex min-h-11 flex-wrap items-center gap-x-related pt-item text-zinc-300 hover:text-white">
        <ChevronDown className="chevron size-4 text-zinc-400" />
        <span className="font-medium text-zinc-100">Use your own floats</span>
        <span>{exact ? 'Figures above use your floats' : combo.float_fit === 'any' ? 'Any float works' : 'Suggested floats filled in'}</span>
      </summary>
      <form noValidate onSubmit={(event) => { event.preventDefault(); evaluate(); }} className="space-y-group pt-item">
        <div className="grid gap-x-section gap-y-related md:grid-cols-2">
          {current.concrete_inputs.map((input, index) => (
            <label key={`${input.slot}:${input.market_hash_name}`} className="flex items-center gap-related">
              <span className="w-6 shrink-0 text-right text-zinc-400">{input.slot}</span>
              <span className="min-w-0 flex-1 text-zinc-100">
                {withStatTrak(input.skin_name, isStatTrak)}
                <span className="block text-zinc-400">{input.is_souvenir ? 'Souvenir ' : ''}{input.wear_name}, {formatFloatRange(input.wear_float_range, 2)}</span>
              </span>
              <input
                id={`float-${skinId}-${combo.rank}-${input.slot}`}
                type="text"
                inputMode="decimal"
                autoComplete="off"
                value={floats[index] ?? ''}
                onChange={(event) => setFloats((values) => values.map((value, slot) => (slot === index ? event.target.value : value)))}
                className="h-11 w-28 shrink-0 rounded-lg border border-zinc-700 bg-zinc-900 px-item text-right text-base text-white outline-none hover:border-violet-300/60 focus:border-violet-300 focus:ring-3 focus:ring-violet-300/25"
              />
            </label>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-sibling">
          <button type="submit" disabled={isEvaluating} className="primary-action">
            {isEvaluating && <LoaderCircle className="size-4 motion-safe:animate-spin" />}
            Calculate with these floats
          </button>
          {exact && <button type="button" onClick={reset} disabled={isEvaluating} className="secondary-action">Reset floats</button>}
          <p role="status" className="text-amber-200">
            {exact && !current.target_matches_requested_wear && `These floats never give ${targetWear}.`}
          </p>
        </div>
        {error && <p role="alert" className="text-red-300">{error}</p>}
      </form>
    </details>
  );
}
