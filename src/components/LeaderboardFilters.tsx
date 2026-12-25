'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { LoaderCircle } from '@keyline-icons/react/sharp/icons/loader-circle';
import { SwitchField } from '@/components/ui/switch';
import { Segment, SegmentedControl } from '@/components/ui/toggle-group';
import type { LeaderboardSort } from '@/lib/tradeup/types';

export interface LeaderboardFilterValues {
  minCost: string;
  maxCost: string;
  specificFloats: boolean;
  sort: LeaderboardSort;
}

const EMPTY: LeaderboardFilterValues = { minCost: '', maxCost: '', specificFloats: false, sort: 'ev' };
const TYPING_PAUSE_MS = 450;

function toUrl(values: LeaderboardFilterValues): string {
  const params = new URLSearchParams();
  if (values.minCost.trim()) params.set('minCost', values.minCost.trim());
  if (values.maxCost.trim()) params.set('maxCost', values.maxCost.trim());
  if (values.specificFloats) params.set('floats', 'specific');
  if (values.sort !== 'ev') params.set('sort', values.sort);
  return params.size > 0 ? `/tradeups?${params}` : '/tradeups';
}

function problemWith({ minCost, maxCost }: LeaderboardFilterValues): string | null {
  const [min, max] = [minCost, maxCost].map((text) => (text.trim() ? Number(text) : null));
  if ([min, max].some((value) => value !== null && (!Number.isFinite(value) || value < 0))) return 'Enter costs as plain numbers, like 25 or 7.50.';
  if (min !== null && max !== null && max < min) return 'The highest cost needs to be at least the lowest cost.';
  return null;
}

// The URL is the source of truth, so every view can be shared and the back
// button works. Changes apply by themselves; there is nothing to submit.
export default function LeaderboardFilters({ applied }: { applied: LeaderboardFilterValues }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [values, setValues] = useState(applied);
  const appliedUrl = toUrl(applied);
  const [seenUrl, setSeenUrl] = useState(appliedUrl);
  const [requestedUrl, setRequestedUrl] = useState(appliedUrl);
  const typing = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // Back, forward and links change the URL from outside; follow them. Our own
  // changes come back the same way and must not overwrite newer typing.
  if (appliedUrl !== seenUrl) {
    setSeenUrl(appliedUrl);
    if (appliedUrl !== requestedUrl) {
      setRequestedUrl(appliedUrl);
      setValues(applied);
    }
  }

  useEffect(() => () => clearTimeout(typing.current), []);

  function apply(next: LeaderboardFilterValues) {
    clearTimeout(typing.current);
    const url = toUrl(next);
    if (problemWith(next) || url === requestedUrl) return;
    setRequestedUrl(url);
    startTransition(() => router.replace(url, { scroll: false }));
  }

  function change(patch: Partial<LeaderboardFilterValues>, wait = 0) {
    const next = { ...values, ...patch };
    setValues(next);
    clearTimeout(typing.current);
    if (wait) typing.current = setTimeout(() => apply(next), wait);
    else apply(next);
  }

  const problem = problemWith(values);
  const isFiltered = toUrl(values) !== '/tradeups';

  return (
    <form
      data-pending={isPending || undefined}
      onSubmit={(event) => { event.preventDefault(); apply(values); }}
      className="relative space-y-related"
    >
      <div className="flex flex-wrap items-end gap-x-section gap-y-group">
        <SegmentedControl label="Rank by" value={values.sort} onValueChange={(sort) => change({ sort: sort as LeaderboardSort })} className="max-sm:w-full">
          <Segment value="ev"><span className="sm:hidden">Value</span><span className="max-sm:hidden">Expected value</span></Segment>
          <Segment value="roi">ROI</Segment>
          <Segment value="chance">Profit chance</Segment>
        </SegmentedControl>

        <fieldset className="max-sm:w-full">
          <legend className="mb-related text-sm text-zinc-300">Contract cost</legend>
          <div className="flex items-center gap-related">
            <CostField label="Lowest contract cost in dollars" placeholder="0" value={values.minCost} invalid={problem !== null} onChange={(minCost) => change({ minCost }, TYPING_PAUSE_MS)} onBlur={() => apply(values)} />
            <span className="text-sm text-zinc-400">to</span>
            <CostField label="Highest contract cost in dollars" placeholder="Any" value={values.maxCost} invalid={problem !== null} onChange={(maxCost) => change({ maxCost }, TYPING_PAUSE_MS)} onBlur={() => apply(values)} />
          </div>
        </fieldset>

        <SwitchField checked={values.specificFloats} onCheckedChange={(specificFloats) => change({ specificFloats })}>
          Include contracts that need specific floats
        </SwitchField>

        {isFiltered && (
          <button type="button" onClick={() => change(EMPTY)} className="text-action min-h-11 text-sm">Reset</button>
        )}
        <span role="status" className="absolute top-0 right-0 text-violet-300">
          {isPending && <><LoaderCircle className="size-5 motion-safe:animate-spin" /><span className="sr-only">Updating contracts…</span></>}
        </span>
      </div>
      {problem && <p role="alert" id="cost-problem" className="text-sm text-red-300">{problem}</p>}
    </form>
  );
}

function CostField({ label, value, placeholder, invalid, onChange, onBlur }: {
  label: string;
  value: string;
  placeholder: string;
  invalid: boolean;
  onChange: (value: string) => void;
  onBlur: () => void;
}) {
  return (
    <span className="relative max-sm:flex-1">
      <span aria-hidden className="pointer-events-none absolute inset-y-0 left-3 grid place-items-center text-base text-zinc-400">$</span>
      <input
        type="text"
        inputMode="decimal"
        autoComplete="off"
        aria-label={label}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? 'cost-problem' : undefined}
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        onBlur={onBlur}
        className="h-11 w-full rounded-lg border border-zinc-700 bg-zinc-900 pr-related pl-section text-base text-white tabular-nums outline-none placeholder:text-zinc-400 hover:border-violet-300/60 focus:border-violet-300 focus:ring-3 focus:ring-violet-300/25 aria-invalid:border-red-400 sm:w-24 sm:pl-[calc(var(--space-section)*0.875)]"
      />
    </span>
  );
}
