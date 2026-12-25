interface FallbackPriceProps {
  priceCents: number | null;
  isLastSoldPrice?: boolean;
  normalClassName?: string;
  fallbackClassName?: string;
  nullClassName?: string;
  nullLabel?: string;
  suffix?: string;
  tooltipText?: string;
  tooltipPlacement?: 'top' | 'bottom';
}

function formatPrice(cents: number | null): string {
  if (cents == null) return '-';
  return `$${(cents / 100).toFixed(2)}`;
}

export default function FallbackPrice({
  priceCents,
  isLastSoldPrice = false,
  normalClassName = 'text-zinc-400',
  fallbackClassName = 'text-orange-400',
  nullClassName = 'text-zinc-400',
  nullLabel = 'No price',
  suffix = '',
  tooltipText = 'No active listings. Showing the last sold price.',
  tooltipPlacement = 'bottom',
}: FallbackPriceProps) {
  if (priceCents == null) {
    return <span className={nullClassName}>{nullLabel}</span>;
  }

  if (!isLastSoldPrice) {
    return <span className={normalClassName}>{formatPrice(priceCents)}{suffix}</span>;
  }

  const tooltipPositionClassName = tooltipPlacement === 'top'
    ? 'bottom-full right-0 mb-related'
    : 'top-full right-0 mt-related';

  return (
    <span
      className="group relative inline-flex items-center whitespace-nowrap cursor-help outline-none"
      tabIndex={0}
      aria-label={tooltipText}
    >
      <span className={fallbackClassName}>{formatPrice(priceCents)}{suffix}</span>
      <span className={fallbackClassName}>*</span>
      <span className={`pointer-events-none absolute z-50 hidden w-max max-w-xs whitespace-normal rounded-lg border border-zinc-600 bg-zinc-900 px-item py-item-y text-left text-xs leading-snug text-zinc-200 shadow-lg group-hover:block group-focus-within:block ${tooltipPositionClassName}`}>
        {tooltipText}
      </span>
    </span>
  );
}
