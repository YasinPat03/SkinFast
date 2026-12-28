import { useState } from 'react';
import { CURRENCIES, fromDollarText, toDollarText } from '@/lib/currency';
import { useCurrency } from '@/lib/currency-store';
import { currencySymbol } from '@/lib/format';

// A lowest and a highest amount, shared by every list that filters on price. People
// type in their own currency; `min` and `max` are US dollars, as in the address.

export function amountProblem(lowest: string, highest: string): string | null {
  const [min, max] = [lowest, highest].map((text) => (text.trim() ? Number(text) : null));
  if ([min, max].some((value) => value !== null && (!Number.isFinite(value) || value < 0))) return 'Enter amounts as plain numbers, like 25 or 7.50.';
  if (min !== null && max !== null && max < min) return 'The highest amount needs to be at least the lowest.';
  return null;
}

// The message for a range that doesn't work is the caller's to place, under `problemId`.
export default function AmountRange({ legend, name, min, max, problemId, onChange, onBlur, className = '', fieldClassName }: {
  legend: string;
  // What is being priced, for screen readers: "Lowest contract cost (Euro)".
  name: string;
  min: string;
  max: string;
  problemId: string;
  onChange: (end: 'min' | 'max', value: string) => void;
  onBlur: () => void;
  className?: string;
  fieldClassName: string;
}) {
  const isWrong = amountProblem(min, max) !== null;
  const field = (end: 'min' | 'max', value: string) => (
    <AmountField
      label={`${end === 'min' ? 'Lowest' : 'Highest'} ${name}`}
      value={value}
      placeholder={end === 'min' ? '0' : 'Any'}
      problemId={isWrong ? problemId : undefined}
      onChange={(next) => onChange(end, next)}
      onBlur={onBlur}
      className={fieldClassName}
    />
  );
  return (
    <fieldset className={`min-w-0 ${className}`}>
      <legend className="mb-related text-sm text-zinc-300">{legend}</legend>
      <div className="flex items-center gap-related">
        {field('min', min)}
        <span className="text-sm text-zinc-400">to</span>
        {field('max', max)}
      </div>
    </fieldset>
  );
}

function AmountField({ label, value, placeholder, problemId, onChange, onBlur, className }: {
  label: string;
  value: string;
  placeholder: string;
  problemId: string | undefined;
  onChange: (value: string) => void;
  onBlur: () => void;
  className: string;
}) {
  const currency = useCurrency();
  // What was typed, for as long as it stands for the value: "7.50" shouldn't turn into "7.5".
  const [typed, setTyped] = useState({ text: value, value, code: 'USD' });
  const text = typed.value === value && typed.code === currency.code ? typed.text : fromDollarText(value, currency);
  const symbol = currencySymbol(currency);

  return (
    <span className={`relative ${className}`} data-price={value ? currency.code : undefined}>
      <span aria-hidden data-price={currency.code} className="pointer-events-none absolute inset-y-0 left-3 grid place-items-center text-base text-zinc-400">{symbol}</span>
      <input
        type="text"
        inputMode="decimal"
        autoComplete="off"
        aria-label={`${label} (${CURRENCIES[currency.code].name})`}
        aria-invalid={problemId ? true : undefined}
        aria-describedby={problemId}
        value={text}
        placeholder={placeholder}
        onChange={(event) => {
          const next = toDollarText(event.target.value, currency);
          setTyped({ text: event.target.value, value: next, code: currency.code });
          onChange(next);
        }}
        onBlur={onBlur}
        className="field w-full min-w-0 pr-related pl-section tabular-nums sm:pl-[calc(var(--space-section)*0.875)]"
        // Room for symbols longer than "$".
        style={symbol.length > 1 ? { paddingLeft: `${symbol.length * 0.7 + 1.1}rem` } : undefined}
      />
    </span>
  );
}
