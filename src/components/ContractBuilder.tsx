'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronDown } from '@keyline-icons/react/sharp/icons/chevron-down';
import { Link as LinkIcon } from '@keyline-icons/react/sharp/icons/link';
import { Minus } from '@keyline-icons/react/sharp/icons/minus';
import { Plus } from '@keyline-icons/react/sharp/icons/plus';
import { Search } from '@keyline-icons/react/sharp/icons/search';
import { X } from '@keyline-icons/react/sharp/icons/x';
import Notice from '@/components/Notice';
import OutcomeStrip from '@/components/OutcomeStrip';
import Price from '@/components/Price';
import SkinImage from '@/components/SkinImage';
import { Skeleton } from '@/components/ui/skeleton';
import { SwitchField } from '@/components/ui/switch';
import { useCurrency } from '@/lib/currency-store';
import { formatChance, formatFloatRange, formatPrice, formatSignedPercent, pluralize, steamListingUrl } from '@/lib/format';
import { WEAR_ORDER, rarityTextColor, shortWear } from '@/lib/skin-display';
import { skinHref } from '@/lib/slug';
import { type Build, type BuildLine, buildHref, encodeBuild } from '@/lib/tradeup/build-url';
import type { BuildEvaluation, BuildInput, BuildOption, BuildOutcome } from '@/lib/tradeup/types';

const TYPING_PAUSE_MS = 250;

const RARITIES = [
  ['', 'Any rarity'],
  ['rarity_common_weapon', 'Consumer Grade'],
  ['rarity_uncommon_weapon', 'Industrial Grade'],
  ['rarity_rare_weapon', 'Mil-Spec Grade'],
  ['rarity_mythical_weapon', 'Restricted'],
  ['rarity_legendary_weapon', 'Classified'],
  ['rarity_ancient_weapon', 'Covert'],
] as const;

export default function ContractBuilder({ initialBuild, initialEvaluation }: {
  initialBuild: Build;
  initialEvaluation: BuildEvaluation;
}) {
  // Lines the server could not use are gone from its answer; drop them here too.
  const [build, setBuild] = useState(() => keepUsable(initialBuild, initialEvaluation));
  const [evaluation, setEvaluation] = useState(initialEvaluation);
  const [answeredFor, setAnsweredFor] = useState(() => encodeBuild(build));
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const key = encodeBuild(build);
  const isPending = key !== answeredFor;
  const filled = build.lines.reduce((sum, line) => sum + line.quantity, 0);
  const { size } = evaluation;
  const room = size - filled;

  useEffect(() => {
    if (key === answeredFor) return;
    // The address always holds the contract, ready to copy or bookmark.
    window.history.replaceState(null, '', buildHref(build));
    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch(`/api/tradeup/build?${key}`, { signal: controller.signal });
        if (!res.ok) throw new Error(String(res.status));
        const next: BuildEvaluation = await res.json();
        const usable = keepUsable(build, next);
        setFailed(false);
        setEvaluation({ ...next, inputs: next.inputs.map((input, index) => ({ ...input, line: index })) });
        setBuild(usable);
        setAnsweredFor(encodeBuild(usable));
        if (usable !== build) window.history.replaceState(null, '', buildHref(usable));
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    })();
    return () => controller.abort();
  }, [build, key, answeredFor, attempt]);

  function changeLine(index: number, patch: Partial<BuildLine> | null) {
    setBuild((current) => ({
      ...current,
      lines: current.lines.flatMap((line, at) => (at !== index ? [line] : patch ? [{ ...line, ...patch }] : [])),
    }));
  }

  function add(option: BuildOption, version: BuildOption['versions'][number]) {
    setBuild((current) => {
      const taken = current.lines.reduce((sum, line) => sum + line.quantity, 0);
      if (taken >= size) return current;
      // Copies without a float of their own stack on one line.
      const same = current.lines.findIndex((line) =>
        line.skinId === option.skin_id && line.wear === version.wear && line.souvenir === version.is_souvenir && line.float == null);
      if (same >= 0) {
        return { ...current, lines: current.lines.map((line, at) => (at === same ? { ...line, quantity: line.quantity + 1 } : line)) };
      }
      return {
        ...current,
        lines: [...current.lines, { skinId: option.skin_id, wear: version.wear, souvenir: version.is_souvenir, quantity: 1, float: null }],
      };
    });
  }

  return (
    <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:grid-rows-[auto_1fr]">
      <section aria-labelledby="inputs-title" className="min-w-0 space-y-group p-panel">
        <div className="flex flex-wrap items-center justify-between gap-x-section gap-y-related">
          <h2 id="inputs-title" className="text-base font-medium text-white">
            Goes in <span className="font-normal text-zinc-300 tabular-nums">{filled} of {size}</span>
          </h2>
          <div className="flex flex-wrap items-center gap-x-section">
            <SwitchField checked={build.statTrak} onCheckedChange={(statTrak) => setBuild((current) => ({ ...current, statTrak }))}>StatTrak</SwitchField>
            {build.lines.length > 0 && (
              <button type="button" onClick={() => setBuild((current) => ({ ...current, lines: [] }))} className="text-action min-h-11 text-sm">Start over</button>
            )}
          </div>
        </div>
        <Slots filled={filled} size={size} />
        {evaluation.problems.length > 0 && !isPending && (
          <Notice role="status">{evaluation.problems.map((problem) => <p key={problem}>{problem}</p>)}</Notice>
        )}
        {build.lines.length === 0 ? (
          <p className="text-base text-zinc-300">Nothing yet. Pick a skin below, or <Link href="/tradeups" className="text-action">start from one of the best trade ups</Link>.</p>
        ) : (
          <ul className="divide-y divide-white/10 border-t border-white/10">
            {build.lines.map((line, index) => (
              <Line
                // Not the wear: typing a float can change it.
                key={`${line.skinId}:${line.souvenir}:${index}`}
                line={line}
                input={inputFor(evaluation, line, index)}
                statTrak={build.statTrak}
                room={room}
                onChange={(patch) => changeLine(index, patch)}
              />
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="result-title" className="min-w-0 border-white/10 max-lg:border-t lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:border-l">
        <div className="space-y-section p-panel lg:sticky lg:top-(--header-height)">
          <div className="flex flex-wrap items-center justify-between gap-related">
            <h2 id="result-title" className="text-base font-medium text-white">Comes out</h2>
            {build.lines.length > 0 && <CopyLink />}
          </div>
          {failed && (
            <div role="alert" className="flex flex-wrap items-center gap-x-related text-sm text-red-300">
              The figures didn’t update.
              <button type="button" onClick={() => setAttempt((count) => count + 1)} className="text-action min-h-11">Try again</button>
            </div>
          )}
          <div aria-busy={isPending} className={`transition-opacity duration-150 ${isPending ? 'opacity-50' : ''}`}>
            <Result evaluation={evaluation} />
          </div>
        </div>
      </section>

      <Picker
        statTrak={build.statTrak}
        rarityId={build.lines.length > 0 ? evaluation.input_rarity_id : null}
        rarityName={evaluation.input_rarity_name}
        isFull={room <= 0}
        onAdd={add}
      />
    </div>
  );
}

// The figures for a line, also while lines above it have just been removed.
function inputFor({ inputs }: BuildEvaluation, line: BuildLine, index: number): BuildInput | undefined {
  const isSame = (input: BuildInput) => input.skin_id === line.skinId && input.is_souvenir === line.souvenir;
  return inputs.find((input) => input.line === index && isSame(input)) ??
    inputs.find((input) => isSame(input) && input.wear_name === line.wear);
}

// Returns the same object when nothing had to go.
function keepUsable(build: Build, evaluation: BuildEvaluation): Build {
  const lines = evaluation.inputs.map((input) => ({ ...build.lines[input.line], wear: input.wear_name, quantity: input.quantity }));
  const usable = { ...build, lines };
  return encodeBuild(usable) === encodeBuild(build) ? build : usable;
}

function Slots({ filled, size }: { filled: number; size: number }) {
  return (
    <div aria-hidden className="flex h-2 gap-bound">
      {Array.from({ length: size }, (_, index) => (
        <span key={index} className={`flex-1 ${index < filled ? 'bg-violet-300' : 'dither-fill text-zinc-700'}`} />
      ))}
    </div>
  );
}

function Line({ line, input, statTrak, room, onChange }: {
  line: BuildLine;
  // Missing for a moment after a skin is added.
  input: BuildInput | undefined;
  statTrak: boolean;
  room: number;
  onChange: (patch: Partial<BuildLine> | null) => void;
}) {
  const [text, setText] = useState(line.float == null ? '' : String(line.float));
  const [low, high] = input?.skin_float_range ?? [0, 1];
  const typed = text.trim() ? Number(text) : null;
  const isWrong = typed != null && !(typed >= low && typed <= high);
  const name = input?.skin_name ?? '';

  function changeFloat(value: string) {
    setText(value);
    const next = value.trim() ? Number(value) : null;
    if (next == null || (next >= low && next <= high)) onChange({ float: next });
  }

  if (!input) return <li className="py-item"><Skeleton className="h-16 w-full" /></li>;
  return (
    <li className="space-y-related py-item text-sm tabular-nums">
      <div className="flex items-center gap-sibling">
        <SkinImage src={input.image_url} width={64} height={48} />
        <div className="min-w-0 flex-1">
          <Link href={skinHref(input.skin_name)} prefetch={false} className="text-base font-medium text-white hover:underline">{statTrak ? 'StatTrak™ ' : ''}{name}</Link>
          <span className="block text-zinc-300">{input.is_souvenir ? 'Souvenir ' : ''}{input.wear_name}</span>
          <span className="block text-zinc-400">{input.collection_name}</span>
        </div>
        <a href={steamListingUrl(input.market_hash_name)} target="_blank" rel="noreferrer" className="text-right text-base font-medium text-white underline decoration-white/25 underline-offset-4 hover:decoration-violet-300">
          {input.total_cents == null ? 'Not for sale' : <Price cents={input.total_cents} />}
          <span className="sr-only"> on Steam (opens in a new tab)</span>
        </a>
        <button type="button" onClick={() => onChange(null)} aria-label={`Remove ${name}`} className="grid size-11 shrink-0 place-items-center rounded-lg text-zinc-400 hover:bg-white/5 hover:text-white">
          <X className="size-5" />
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-x-group gap-y-related">
        <div role="group" aria-label={`Copies of ${name}`} className="flex h-11 items-center rounded-lg border border-zinc-700 bg-zinc-900">
          <button type="button" disabled={line.quantity <= 1} onClick={() => onChange({ quantity: line.quantity - 1 })} aria-label="One fewer" className="grid size-11 place-items-center text-zinc-300 hover:text-white disabled:opacity-40"><Minus className="size-4" /></button>
          <span aria-live="polite" className="min-w-6 text-center text-base text-white">{line.quantity}</span>
          <button type="button" disabled={room <= 0} onClick={() => onChange({ quantity: line.quantity + 1 })} aria-label="One more" className="grid size-11 place-items-center text-zinc-300 hover:text-white disabled:opacity-40"><Plus className="size-4" /></button>
        </div>
        {room > 1 && (
          <button type="button" onClick={() => onChange({ quantity: line.quantity + room })} className="text-action min-h-11">Fill with this</button>
        )}
        <label className="ml-auto flex items-center gap-related text-zinc-300">
          Float
          <input
            type="text"
            inputMode="decimal"
            autoComplete="off"
            placeholder="Any"
            value={text}
            aria-invalid={isWrong || undefined}
            aria-label={`Float of ${name}. Leave empty for any float.`}
            onChange={(event) => changeFloat(event.target.value)}
            className="field w-28 text-right"
          />
        </label>
      </div>
      {isWrong && <p role="alert" className="text-right text-red-300">This skin’s float goes from {low.toFixed(2)} to {high.toFixed(2)}.</p>}
      {input.total_cents == null && (
        <p className="text-amber-200">{input.for_sale != null && input.price_cents != null ? `Only ${input.for_sale} for sale right now.` : 'Nobody is selling this right now.'}</p>
      )}
      {input.total_cents != null && input.price_cents != null && input.cost_checked && input.total_cents > input.price_cents * input.quantity * 1.02 && (
        <p className="text-zinc-400">The first copy costs <Price cents={input.price_cents} />. The rest cost more.</p>
      )}
    </li>
  );
}

// Cleanest first, as everywhere else, so a wear sits in the same place on every row.
function inWearOrder(versions: BuildOption['versions']): BuildOption['versions'] {
  return [...versions].sort((a, b) => Number(a.is_souvenir) - Number(b.is_souvenir) || WEAR_ORDER.indexOf(a.wear) - WEAR_ORDER.indexOf(b.wear));
}

function Picker({ statTrak, rarityId, rarityName, isFull, onAdd }: {
  statTrak: boolean;
  // Set once the contract has a skin in it: every other one has to match.
  rarityId: string | null;
  rarityName: string | null;
  isFull: boolean;
  onAdd: (option: BuildOption, version: BuildOption['versions'][number]) => void;
}) {
  const currency = useCurrency();
  const [query, setQuery] = useState('');
  const [chosenRarity, setChosenRarity] = useState('');
  const [found, setFound] = useState<{ options: BuildOption[]; total: number } | null>(null);
  const [failed, setFailed] = useState(false);
  const firstRun = useRef(true);
  const rarity = rarityId ?? chosenRarity;

  useEffect(() => {
    const controller = new AbortController();
    const wait = setTimeout(async () => {
      const params = new URLSearchParams({ q: query.trim(), rarity, ...(statTrak ? { st: '1' } : {}) });
      try {
        const res = await fetch(`/api/tradeup/options?${params}`, { signal: controller.signal });
        if (!res.ok) throw new Error(String(res.status));
        setFound(await res.json());
        setFailed(false);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }, firstRun.current ? 0 : TYPING_PAUSE_MS);
    firstRun.current = false;
    return () => { clearTimeout(wait); controller.abort(); };
  }, [query, rarity, statTrak]);

  return (
    <section aria-labelledby="picker-title" className="min-w-0 space-y-group border-t border-white/10 p-panel">
      <h2 id="picker-title" className="text-base font-medium text-white">Add skins</h2>
      <div className="flex flex-wrap gap-related">
        <div className="relative min-w-0 flex-1 basis-60">
          <Search className="pointer-events-none absolute inset-y-0 left-3 my-auto size-5 text-violet-300" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Skin or collection"
            aria-label="Find a skin or a collection"
            autoComplete="off"
            className="field w-full pl-[calc(var(--space-region)+var(--space-related))]"
          />
        </div>
        {rarityId ? (
          <p className="flex min-h-11 items-center text-sm text-zinc-300">{rarityName} only</p>
        ) : (
          <select value={chosenRarity} onChange={(event) => setChosenRarity(event.target.value)} aria-label="Rarity" className="field">
            {RARITIES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        )}
      </div>
      {isFull && <p role="status" className="text-sm text-zinc-300">The contract is full. Remove a skin to add another.</p>}

      {failed ? (
        <p role="alert" className="text-sm text-red-300">The skins didn’t load. Change the search to try again.</p>
      ) : !found ? (
        <div role="status" className="space-y-related"><span className="sr-only">Loading skins…</span>{Array.from({ length: 5 }, (_, index) => <Skeleton key={index} className="h-29 w-full" />)}</div>
      ) : found.options.length === 0 ? (
        <p className="text-base text-zinc-300">No {statTrak ? 'StatTrak ' : ''}skin that can go in matches that.</p>
      ) : (
        <>
          <div tabIndex={0} role="region" aria-label="Skins you can add" className="max-h-[36rem] overflow-y-auto border-y border-white/10 focus-visible:outline-2 focus-visible:outline-violet-300">
            <ul className="divide-y divide-white/10">
              {found.options.map((option) => (
                <li key={option.skin_id} className="flex items-center gap-sibling py-item text-sm">
                  <SkinImage src={option.image_url} width={64} height={48} />
                  <div className="min-w-0 flex-1 space-y-related">
                    <p>
                      <span className="font-medium text-white">{option.skin_name}</span>
                      <span className="block text-zinc-400"><span style={{ color: rarityTextColor(option.rarity_id) }}>{option.rarity_name}</span>, {option.collection_name}</span>
                    </p>
                    <div className="flex flex-wrap gap-related tabular-nums">
                      {inWearOrder(option.versions).map((version) => (
                        <button
                          key={`${version.wear}:${version.is_souvenir}`}
                          type="button"
                          disabled={isFull}
                          onClick={() => onAdd(option, version)}
                          aria-label={`Add ${option.skin_name}, ${version.is_souvenir ? 'Souvenir ' : ''}${version.wear}, ${formatPrice(version.price_cents, currency)}`}
                          className="flex min-h-11 items-center gap-related rounded-lg border border-zinc-700 bg-zinc-900 px-item text-zinc-300 enabled:hover:border-violet-300 enabled:hover:text-white disabled:opacity-50"
                        >
                          <span className={version.is_souvenir ? 'text-yellow-300' : ''}>{version.is_souvenir && 'Souv. '}{shortWear(version.wear)}</span>
                          <span className="text-white"><Price cents={version.price_cents} /></span>
                        </button>
                      ))}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </div>
          <p className="text-sm text-zinc-400 tabular-nums">
            {found.total > found.options.length ? `The ${found.options.length} cheapest of ${pluralize(found.total, 'skin')}. Search to narrow it down.` : pluralize(found.total, 'skin')}
          </p>
        </>
      )}
    </section>
  );
}

function CopyLink() {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <button
      type="button"
      onClick={() => navigator.clipboard.writeText(window.location.href).then(() => setCopied(true), () => setCopied(false))}
      className="secondary-action"
    >
      <LinkIcon className="size-4" />
      <span aria-live="polite">{copied ? 'Copied' : 'Copy link'}</span>
    </button>
  );
}

function Result({ evaluation }: { evaluation: BuildEvaluation }) {
  const { result, filled, size } = evaluation;
  if (!result) {
    return <p className="text-base text-zinc-300">Add a skin to see what the contract can give you.</p>;
  }
  const isPartial = filled < size;
  const evColor = result.ev_cents >= 0 ? 'text-green-400' : 'text-red-400';
  const [evLow, evHigh] = result.ev_range_cents;
  const slow = result.outcomes.filter((outcome) => outcome.is_slow).reduce((sum, outcome) => sum + outcome.probability, 0);
  // Without a cost there is no gain, loss or chance of profit to speak of.
  const cost = evaluation.cost_complete ? result.full_cost_cents : null;
  const isEstimate = !isPartial && cost != null && !evaluation.cost_checked;
  const hasFloats = evaluation.inputs.some((input) => input.float != null);

  return (
    <div className="space-y-section text-sm tabular-nums">
      {cost == null ? (
        <div>
          <p className="text-zinc-400">On average you keep</p>
          <p className="text-3xl font-semibold text-white"><Price cents={result.expected_return_cents} /></p>
          <p className="mt-bound text-pretty text-zinc-300">There aren’t enough copies for sale to know the cost, so we can’t say what you’d gain or lose.</p>
        </div>
      ) : (
        <div className="space-y-group">
          <div>
            <p className="text-zinc-400">On average you {result.ev_cents >= 0 ? 'gain' : 'lose'}</p>
            <p className={`text-3xl font-semibold ${evColor}`}><Price cents={Math.abs(result.ev_cents)} /></p>
            {evLow !== evHigh && (
              <p className="mt-bound text-zinc-300"><Price cents={evLow} signed /> to <Price cents={evHigh} signed />, depending on floats</p>
            )}
          </div>
          <div className="space-y-related">
            <OutcomeStrip label="chance of coming out ahead" segments={result.outcomes.map((outcome) => ({ share: outcome.probability, good: (outcome.net_cents ?? 0) > cost }))} />
            <p className="text-zinc-300"><span className="font-medium text-white">{formatChance(result.profit_chance)}</span> chance of coming out ahead</p>
          </div>
          <dl className="space-y-related [&_dd]:text-right [&_dd]:text-white [&_dt]:text-zinc-400 [&>div]:flex [&>div]:justify-between [&>div]:gap-sibling">
            <div><dt>{isPartial ? 'Cost, if filled the same way' : evaluation.cost_checked ? 'Cost' : 'Cost, estimated'}</dt><dd><Price cents={cost} /></dd></div>
            <div><dt>You keep on average</dt><dd><Price cents={result.expected_return_cents} /></dd></div>
            <div><dt>Return on cost</dt><dd>{formatSignedPercent(result.roi_percent)}</dd></div>
          </dl>
        </div>
      )}

      {(isPartial || slow > 0 || hasFloats || isEstimate) && (
        <div className="space-y-related">
          {isPartial && <Notice><p>{pluralize(size - filled, 'slot')} still open. Figures assume you fill them with more of the same.</p></Notice>}
          {isEstimate && <Notice><p>We haven’t read every listing yet, so the cost assumes each copy sells at the lowest price. Expect to pay more.</p></Notice>}
          {hasFloats && <Notice><p>You set floats. Copies with those floats can cost more than the cheapest ones counted here.</p></Notice>}
          {slow > 0 && <Notice><p>There’s a {formatChance(slow)} chance of a skin that sells less than once a week.</p></Notice>}
        </div>
      )}

      <ul className="max-h-96 divide-y divide-white/10 overflow-y-auto border-t lg:max-h-[32rem] border-white/10">
        {result.outcomes.map((outcome) => <Outcome key={outcome.skin_id} outcome={outcome} cost={cost} statTrak={evaluation.stattrak} />)}
      </ul>

      {result.float_steps.length > 1 && <FloatSteps evaluation={evaluation} result={result} />}
    </div>
  );
}

function Outcome({ outcome, cost, statTrak }: { outcome: BuildOutcome; cost: number | null; statTrak: boolean }) {
  const others = outcome.possible_wears.filter((wear) => wear !== outcome.wear);
  const isAhead = cost != null && (outcome.net_cents ?? 0) > cost;
  return (
    <li className="flex items-center gap-related py-item-y">
      {cost != null && <span aria-hidden className={`h-3 w-3 shrink-0 ${isAhead ? 'bg-green-400' : 'dither-fill text-zinc-500'}`} />}
      <SkinImage src={outcome.image_url} width={48} height={36} />
      <div className="min-w-0 flex-1">
        <Link href={skinHref(outcome.skin_name)} prefetch={false} className="text-white hover:underline">{statTrak ? 'StatTrak™ ' : ''}{outcome.skin_name}</Link>
        <span className="block text-zinc-400">
          {outcome.wear}
          {outcome.float_range && <>, <span className="whitespace-nowrap">float {outcome.float_range[0] === outcome.float_range[1] ? outcome.float_range[0].toFixed(4) : formatFloatRange(outcome.float_range)}</span></>}
        </span>
        {others.length > 0 && <span className="block text-amber-200">Could be {others.join(' or ')}</span>}
        {outcome.price_cents == null && <span className="block text-amber-200">No recorded sales, counted as <Price cents={0} as="short" /></span>}
      </div>
      <span className="text-right text-zinc-300">{formatChance(outcome.probability)}</span>
      <span className={`min-w-16 shrink-0 text-right sm:min-w-20 ${isAhead ? 'text-green-400' : 'text-white'}`}><Price cents={outcome.net_cents} /></span>
    </li>
  );
}

function FloatSteps({ evaluation, result }: { evaluation: BuildEvaluation; result: NonNullable<BuildEvaluation['result']> }) {
  // With one kind of skin the average can be given as a float to look for.
  const ranges = new Set(evaluation.inputs.map((input) => input.skin_float_range.join()));
  const [low, high] = ranges.size === 1 ? evaluation.inputs[0].skin_float_range : [0, 1];
  const toFloat = (share: number) => low + share * (high - low);
  return (
    <details className="border-t border-white/10">
      <summary className="flex min-h-11 items-center gap-related pt-item font-medium text-zinc-200 hover:text-white">
        <ChevronDown className="chevron size-4 text-zinc-400" />
        How floats change the result
      </summary>
      <div className="space-y-related pt-related">
        <p className="text-pretty text-zinc-300">
          {ranges.size === 1
            ? 'What you’d keep on average for each average float of the skins you put in.'
            : 'What you’d keep on average, by how worn the inputs are: 0 is the cleanest each skin can be, 1 the most worn.'}
        </p>
        <table className="w-full">
          <thead className="text-zinc-400"><tr><th scope="col" className="py-item-y text-left font-medium">{ranges.size === 1 ? 'Average float' : 'Average wear'}</th><th scope="col" className="py-item-y text-right font-medium">You keep</th></tr></thead>
          <tbody className="divide-y divide-white/10">
            {result.float_steps.map((step) => (
              <tr key={step.range[0]} className={step.current ? 'text-white' : 'text-zinc-300'}>
                <th scope="row" className="py-item-y text-left font-normal">
                  {formatFloatRange([toFloat(step.range[0]), toFloat(step.range[1])])}
                  {step.current && <span className="tag ml-related bg-violet-300/15 text-violet-200">Yours</span>}
                </th>
                <td className="py-item-y text-right"><Price cents={step.return_cents} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
