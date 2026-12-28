'use client';

import { ChevronDown } from '@keyline-icons/react/sharp/icons/chevron-down';
import { CURRENCIES } from '@/lib/currency';
import { chooseCurrency, useCurrencyState } from '@/lib/currency-store';

// The header shows only the code; the menu on phones has room for the name.
export default function CurrencyPicker({ variant }: { variant: 'header' | 'menu' }) {
  const { currency: { code }, hasFailed, rates } = useCurrencyState();
  const offered = Object.keys(CURRENCIES).filter((option) => option === 'USD' || (rates ? rates[option] : !hasFailed));
  const select = (className: string) => (
    <select value={code} onChange={(event) => chooseCurrency(event.target.value)} className={className}>
      {offered.map((option) => <option key={option} value={option}>{CURRENCIES[option].name} ({option})</option>)}
      {hasFailed && <option disabled>Other currencies didn’t load. Reload the page to try again.</option>}
    </select>
  );

  if (variant === 'menu') {
    return (
      <label className="flex min-h-11 items-center justify-between gap-group text-base font-medium text-zinc-200">
        Currency
        <span data-price={code} className="min-w-0">{select('field w-full')}</span>
      </label>
    );
  }
  return (
    <label className="relative flex h-11 shrink-0 items-center gap-bound rounded-lg text-sm font-medium text-zinc-300 hover:text-white has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-violet-300">
      <span className="sr-only">Currency</span>
      <span aria-hidden data-price={code}>{code}</span>
      <ChevronDown className="size-4 text-zinc-400" />
      {select('absolute inset-0 w-full cursor-pointer bg-zinc-900 text-white opacity-0')}
    </label>
  );
}
