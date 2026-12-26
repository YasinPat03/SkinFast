'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { LoaderCircle } from '@keyline-icons/react/sharp/icons/loader-circle';
import AmountRange, { amountProblem } from '@/components/AmountRange';
import { SwitchField } from '@/components/ui/switch';
import { Segment, SegmentedControl } from '@/components/ui/toggle-group';
import type { LeaderboardInputs, LeaderboardSort } from '@/lib/tradeup/types';

export interface LeaderboardFilterValues {
  minCost: string;
  maxCost: string;
  specificFloats: boolean;
  sort: LeaderboardSort;
  inputs: LeaderboardInputs;
}

const EMPTY: LeaderboardFilterValues = { minCost: '', maxCost: '', specificFloats: false, sort: 'ev', inputs: 'all' };
const TYPING_PAUSE_MS = 450;

function toUrl(values: LeaderboardFilterValues): string {
  const params = new URLSearchParams();
  if (values.minCost.trim()) params.set('minCost', values.minCost.trim());
  if (values.maxCost.trim()) params.set('maxCost', values.maxCost.trim());
  if (values.specificFloats) params.set('floats', 'specific');
  if (values.sort !== 'ev') params.set('sort', values.sort);
  if (values.inputs !== 'all') params.set('skins', values.inputs);
  return params.size > 0 ? `/tradeups?${params}` : '/tradeups';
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
    if (amountProblem(next.minCost, next.maxCost) || url === requestedUrl) return;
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

  const problem = amountProblem(values.minCost, values.maxCost);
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

        <SegmentedControl label="Skins in the contract" value={values.inputs} onValueChange={(inputs) => change({ inputs: inputs as LeaderboardInputs })} className="max-sm:w-full">
          <Segment value="all">All</Segment>
          <Segment value="single">One skin</Segment>
          <Segment value="mixed">Mixed</Segment>
        </SegmentedControl>

        <AmountRange
          legend="Contract cost"
          name="contract cost"
          min={values.minCost}
          max={values.maxCost}
          problemId="cost-problem"
          onChange={(end, value) => change(end === 'min' ? { minCost: value } : { maxCost: value }, TYPING_PAUSE_MS)}
          onBlur={() => apply(values)}
          className="max-sm:w-full"
          fieldClassName="max-sm:flex-1 sm:w-24"
        />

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
