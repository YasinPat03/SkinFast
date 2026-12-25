// A lowest and a highest amount in dollars, shared by every list that filters on price.

export function amountProblem(lowest: string, highest: string): string | null {
  const [min, max] = [lowest, highest].map((text) => (text.trim() ? Number(text) : null));
  if ([min, max].some((value) => value !== null && (!Number.isFinite(value) || value < 0))) return 'Enter amounts as plain numbers, like 25 or 7.50.';
  if (min !== null && max !== null && max < min) return 'The highest amount needs to be at least the lowest.';
  return null;
}

// The message for a range that doesn't work is the caller's to place, under `problemId`.
export default function AmountRange({ legend, name, min, max, problemId, onChange, onBlur, className = '', fieldClassName }: {
  legend: string;
  // What is being priced, for screen readers: "Lowest contract cost in dollars".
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
    <span className={`relative ${fieldClassName}`}>
      <span aria-hidden className="pointer-events-none absolute inset-y-0 left-3 grid place-items-center text-base text-zinc-400">$</span>
      <input
        type="text"
        inputMode="decimal"
        autoComplete="off"
        aria-label={`${end === 'min' ? 'Lowest' : 'Highest'} ${name} in dollars`}
        aria-invalid={isWrong || undefined}
        aria-describedby={isWrong ? problemId : undefined}
        value={value}
        placeholder={end === 'min' ? '0' : 'Any'}
        onChange={(event) => onChange(end, event.target.value)}
        onBlur={onBlur}
        className="field w-full min-w-0 pr-related pl-section tabular-nums sm:pl-[calc(var(--space-section)*0.875)]"
      />
    </span>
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
