'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { LoaderCircle } from '@keyline-icons/react/sharp/icons/loader-circle';
import { Search } from '@keyline-icons/react/sharp/icons/search';
import { type ExploreValues, exploreHref } from '@/lib/explore-url';

export type SelectOptions = { value: string; label: string; group?: string }[];

const TYPING_PAUSE_MS = 400;

const isAmount = (text: string) => !text.trim() || (Number.isFinite(Number(text)) && Number(text) >= 0);

// The address is the source of truth here too; see LeaderboardFilters.
export default function ExploreFilters({ applied, options }: {
  applied: ExploreValues;
  options: Record<'weapon' | 'rarity' | 'wear' | 'kind' | 'sort', SelectOptions>;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [values, setValues] = useState(applied);
  const appliedUrl = exploreHref(applied);
  const [seenUrl, setSeenUrl] = useState(appliedUrl);
  const [requestedUrl, setRequestedUrl] = useState(appliedUrl);
  // Phones start with the two filters people reach for, unless a link sets others.
  const [showAll, setShowAll] = useState(() => [applied.rarity, applied.wear, applied.kind, applied.min, applied.max].some(Boolean));
  const typing = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  if (appliedUrl !== seenUrl) {
    setSeenUrl(appliedUrl);
    if (appliedUrl !== requestedUrl) {
      setRequestedUrl(appliedUrl);
      setValues(applied);
    }
  }

  useEffect(() => () => clearTimeout(typing.current), []);

  function apply(next: ExploreValues) {
    clearTimeout(typing.current);
    const url = exploreHref(next);
    if (!isAmount(next.min) || !isAmount(next.max) || url === requestedUrl) return;
    setRequestedUrl(url);
    startTransition(() => router.replace(url, { scroll: false }));
  }

  function change(key: keyof ExploreValues, value: string, wait = 0) {
    const next = { ...values, [key]: value };
    setValues(next);
    clearTimeout(typing.current);
    if (wait) typing.current = setTimeout(() => apply(next), wait);
    else apply(next);
  }

  const hidden = showAll ? '' : 'max-sm:hidden';
  const select = (key: keyof typeof options, label: string, className = '') => {
    const groups = [...new Set(options[key].map((option) => option.group))];
    return (
      <label className={`grid min-w-0 gap-related text-sm text-zinc-300 ${className}`}>
        {label}
        <select value={values[key]} onChange={(event) => change(key, event.target.value)} className="field w-full">
          {groups.map((group) => {
            const items = options[key].filter((option) => option.group === group).map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ));
            return group ? <optgroup key={group} label={group}>{items}</optgroup> : items;
          })}
        </select>
      </label>
    );
  };

  const amount = (key: 'min' | 'max', label: string, placeholder: string) => (
    <input
      type="text"
      inputMode="decimal"
      autoComplete="off"
      aria-label={label}
      aria-invalid={!isAmount(values[key]) || undefined}
      placeholder={placeholder}
      value={values[key]}
      onChange={(event) => change(key, event.target.value, TYPING_PAUSE_MS)}
      className="field w-full min-w-0 tabular-nums"
    />
  );

  return (
    <form
      role="search"
      data-pending={isPending || undefined}
      onSubmit={(event) => { event.preventDefault(); apply(values); }}
      className="relative grid grid-cols-2 items-end gap-x-related gap-y-group sm:grid-cols-3 lg:grid-cols-6"
    >
      <label className="col-span-full grid gap-related text-sm text-zinc-300 lg:col-span-4">
        Name
        <span className="relative">
          <Search className="pointer-events-none absolute inset-y-0 left-3 my-auto size-5 text-violet-300" />
          <input
            type="search"
            autoComplete="off"
            value={values.q}
            placeholder="Any skin"
            onChange={(event) => change('q', event.target.value, TYPING_PAUSE_MS)}
            className="field w-full pl-[calc(var(--space-region)+var(--space-related))]"
          />
        </span>
      </label>
      {select('sort', 'Show first', 'sm:col-span-2')}
      {select('weapon', 'Weapon')}
      {select('rarity', 'Rarity', hidden)}
      {select('wear', 'Wear', hidden)}
      {select('kind', 'Version', hidden)}
      <fieldset className={`min-w-0 sm:col-span-2 ${hidden}`}>
        <legend className="mb-related text-sm text-zinc-300">Price in dollars</legend>
        <div className="flex items-center gap-related text-sm text-zinc-400">
          {amount('min', 'Lowest price in dollars', '0')}to{amount('max', 'Highest price in dollars', 'Any')}
        </div>
      </fieldset>
      {!showAll && (
        <button type="button" onClick={() => setShowAll(true)} className="secondary-action col-span-full sm:hidden">More filters</button>
      )}
      <span role="status" className="absolute top-0 right-0 text-violet-300">
        {isPending && <><LoaderCircle className="size-5 motion-safe:animate-spin" /><span className="sr-only">Updating skins…</span></>}
      </span>
    </form>
  );
}
