'use client';

import { type KeyboardEvent, type PointerEvent, type ReactNode, useEffect, useId, useMemo, useRef, useState } from 'react';
import { ChevronDown } from '@keyline-icons/react/sharp/icons/chevron-down';
import Price from '@/components/Price';
import { Segment, SegmentedControl } from '@/components/ui/toggle-group';
import { Skeleton } from '@/components/ui/skeleton';
import { hasDecimals } from '@/lib/currency';
import { useCurrency } from '@/lib/currency-store';
import { formatPrice, formatSignedPercent, pluralize } from '@/lib/format';
import { sellerReceives } from '@/lib/market/fees';
import type { SkinHistory } from '@/lib/market/history';
import { type HistoryRange, RANGES, type SeriesPoint, niceTicks, toSeries } from '@/lib/market/series';
import { WEAR_ORDER, shortWear } from '@/lib/skin-display';

export interface HistoryVariant {
  name: string;
  wear: string;
  kind: 'Normal' | 'StatTrak' | 'Souvenir';
  listedCents: number | null;
  usualCents: number | null;
  sold30d: number | null;
}

const DAY_MS = 86_400_000;
const PRICE_HEIGHT = 220;
const SOLD_HEIGHT = 56;
const GUTTER = 64;
// About how wide one is in the price scale, for amounts too long for the gutter.
const CHARACTER = 7;
const TOP = 12;
// Fewer points than this and the line alone hides how thin the data is.
const DOTS_UP_TO = 30;

function dateLabel(day: number, withYear: boolean): string {
  return new Date(day * DAY_MS).toLocaleDateString('en-US', {
    month: 'short', timeZone: 'UTC', ...(withYear ? { year: 'numeric' } : { day: 'numeric' }),
  });
}

function bucketLabel(day: number, bucketDays: number): string {
  const full = (at: number) => new Date(at * DAY_MS).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  return bucketDays === 1 ? full(day) : `${dateLabel(day, false)} to ${full(day + bucketDays - 1)}`;
}

export default function PriceHistory({ skinId, variants }: { skinId: string; variants: HistoryVariant[] }) {
  // Open on the version people trade most.
  const [selected, setSelected] = useState(() =>
    [...variants].sort((a, b) => Number(b.kind === 'Normal') - Number(a.kind === 'Normal') || (b.sold30d ?? 0) - (a.sold30d ?? 0))[0]);
  const [range, setRange] = useState<HistoryRange>('1y');
  const [history, setHistory] = useState<SkinHistory | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const [today] = useState(() => Math.floor(Date.now() / DAY_MS));

  // Loaded once the chart is close to the screen.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const controller = new AbortController();
    const observer = new IntersectionObserver(async ([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      try {
        const res = await fetch(`/api/skin/${encodeURIComponent(skinId)}/history`, { signal: controller.signal });
        if (!res.ok) throw new Error(String(res.status));
        setHistory((await res.json()).variants);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }, { rootMargin: '300px' });
    observer.observe(root);
    return () => { observer.disconnect(); controller.abort(); };
  }, [skinId, attempt]);

  const kinds = (['Normal', 'StatTrak', 'Souvenir'] as const).filter((kind) => variants.some((variant) => variant.kind === kind));
  const wears = WEAR_ORDER.filter((wear) => variants.some((variant) => variant.kind === selected.kind && variant.wear === wear));

  function pick(kind: string, wear: string) {
    const ofKind = variants.filter((variant) => variant.kind === kind);
    setSelected(ofKind.find((variant) => variant.wear === wear) ?? ofKind[0]);
  }

  const points = history?.[selected.name];
  const series = useMemo(() => (points ? toSeries(points, range, today) : []), [points, range, today]);

  return (
    <div ref={rootRef} className="space-y-group">
      <div className="flex flex-wrap items-end gap-x-section gap-y-group">
        {wears.length > 1 && (
          <SegmentedControl label="Wear" value={selected.wear} onValueChange={(wear) => pick(selected.kind, wear)} className="max-sm:w-full">
            {wears.map((wear) => <Segment key={wear} value={wear} aria-label={wear}>{shortWear(wear)}</Segment>)}
          </SegmentedControl>
        )}
        {kinds.length > 1 && (
          <SegmentedControl label="Version" value={selected.kind} onValueChange={(kind) => pick(kind, selected.wear)} className="max-sm:w-full">
            {kinds.map((kind) => <Segment key={kind} value={kind}>{kind}</Segment>)}
          </SegmentedControl>
        )}
        <SegmentedControl label="Time" value={range} onValueChange={(value) => setRange(value as HistoryRange)} className="max-sm:w-full">
          {(Object.keys(RANGES) as HistoryRange[]).map((key) => <Segment key={key} value={key}>{RANGES[key].label}</Segment>)}
        </SegmentedControl>
      </div>

      <Figures variant={selected} series={series} range={range} />

      {failed ? (
        <div role="alert" className="flex flex-wrap items-center gap-x-related text-sm text-red-300">
          The price history didn’t load.
          <button type="button" onClick={() => { setFailed(false); setAttempt((count) => count + 1); }} className="text-action min-h-11">Load it again</button>
        </div>
      ) : !history ? (
        // As tall as the chart and the line under it, so the page doesn't grow under the reader.
        <div role="status"><span className="sr-only">Loading price history…</span><Skeleton className="h-110 w-full" /></div>
      ) : series.length < 2 ? (
        <p className="border-t border-white/10 pt-group text-base text-zinc-300">
          {!points
            ? 'We haven’t read the sale history of this version yet. It’s added the next time this skin is checked.'
            : 'Too few sales in this time to draw a line. Try a longer one.'}
        </p>
      ) : (
        <>
          <Chart key={`${selected.name}:${range}`} series={series} range={range} name={selected.name} />
          <details className="text-sm text-zinc-300">
            <summary className="flex min-h-11 items-center gap-related font-medium text-zinc-200 hover:text-white">
              <ChevronDown className="chevron size-4 text-zinc-400" />
              Show as a table
            </summary>
            <div tabIndex={0} role="region" aria-label="Price history table" className="max-h-80 overflow-y-auto focus-visible:outline-2 focus-visible:outline-violet-300">
              <table className="w-full max-w-xl tabular-nums">
                <thead className="sticky top-0 bg-zinc-950 text-zinc-400">
                  <tr>
                    <th scope="col" className="py-item-y text-left font-medium">Date</th>
                    <th scope="col" className="py-item-y text-right font-medium">Price</th>
                    <th scope="col" className="py-item-y text-right font-medium">Sold</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {[...series].reverse().map((point) => (
                    <tr key={point.day}>
                      <th scope="row" className="py-item-y text-left font-normal">{bucketLabel(point.day, RANGES[range].bucketDays)}</th>
                      <td className="py-item-y text-right text-white"><Price cents={point.cents} /></td>
                      <td className="py-item-y text-right">{point.sold.toLocaleString('en-US')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </div>
  );
}

function Figures({ variant, series, range }: { variant: HistoryVariant; series: SeriesPoint[]; range: HistoryRange }) {
  const { listedCents, usualCents, sold30d } = variant;
  const gap = listedCents != null && usualCents ? (listedCents / usualCents - 1) * 100 : null;
  const prices = series.map((point) => point.cents);
  const change = series.length > 1 ? (prices[prices.length - 1] / prices[0] - 1) * 100 : null;
  const figures: [string, ReactNode, ReactNode][] = [
    ['Usual price', <Price key="usual" cents={usualCents} />, usualCents ? <>You’d keep <Price cents={sellerReceives(usualCents)} /></> : null],
    ['Cheapest now', <Price key="listed" cents={listedCents} />, gap == null ? null : Math.abs(gap) < 1 ? 'About the usual price' : `${Math.abs(gap).toFixed(0)}% ${gap < 0 ? 'below' : 'above'} usual`],
    ['Sold in 30 days', sold30d == null ? '–' : sold30d.toLocaleString('en-US'), sold30d ? (sold30d >= 30 ? `About ${Math.round(sold30d / 30).toLocaleString('en-US')} a day` : `One every ${pluralize(Math.round(30 / sold30d), 'day')}`) : null],
    [range === 'all' ? 'Since the first sale' : `Over ${RANGES[range].label === '1Y' ? 'a year' : RANGES[range].label === '3M' ? '3 months' : 'a month'}`, change == null ? '–' : formatSignedPercent(change), prices.length > 1 ? <><Price cents={Math.min(...prices)} /> to <Price cents={Math.max(...prices)} /></> : null],
  ];
  return (
    <dl className="grid grid-cols-2 gap-x-section gap-y-group border-t border-white/10 pt-group tabular-nums lg:grid-cols-4">
      {figures.map(([label, value, note]) => (
        <div key={label}>
          <dt className="text-sm text-zinc-400">{label}</dt>
          <dd className="text-xl font-semibold text-white">{value}{note && <span className="block text-sm font-normal text-zinc-300">{note}</span>}</dd>
        </div>
      ))}
    </dl>
  );
}

function Chart({ series, range, name }: { series: SeriesPoint[]; range: HistoryRange; name: string }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  const hintId = useId();
  const currency = useCurrency();
  const { bucketDays, per } = RANGES[range];

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  const prices = series.map((point) => point.cents);
  // Round in the currency people read, not in dollars.
  const ticks = niceTicks(Math.min(...prices) * currency.rate, Math.max(...prices) * currency.rate, hasDecimals(currency) ? 1 : 100).map((tick) => tick / currency.rate);
  const plot = Math.max(0, width - Math.max(GUTTER, ...ticks.map((tick) => formatPrice(tick, currency).length * CHARACTER)));
  const first = series[0].day;
  const span = Math.max(1, series[series.length - 1].day - first);
  const barWidth = Math.max(1, Math.min(16, (plot / (span / bucketDays + 1)) - 2));
  const x = (day: number) => barWidth / 2 + ((day - first) / span) * Math.max(0, plot - barWidth);

  const [low, high] = [ticks[0], ticks[ticks.length - 1]];
  const y = (cents: number) => TOP + (1 - (cents - low) / (high - low)) * (PRICE_HEIGHT - TOP);
  const mostSold = Math.max(...series.map((point) => point.sold));

  const path = series.map((point, index) => `${index ? 'L' : 'M'}${x(point.day).toFixed(1)},${y(point.cents).toFixed(1)}`).join('');
  const dateCount = Math.max(2, Math.min(6, Math.floor(plot / 110)));
  const dates = Array.from({ length: dateCount }, (_, index) => first + Math.round((span * index) / (dateCount - 1)));
  const point = active == null ? null : series[active];

  function follow(event: PointerEvent<SVGSVGElement>) {
    const at = event.clientX - event.currentTarget.getBoundingClientRect().left;
    let nearest = 0;
    series.forEach((entry, index) => {
      if (Math.abs(x(entry.day) - at) < Math.abs(x(series[nearest].day) - at)) nearest = index;
    });
    setActive(nearest);
  }

  function step(event: KeyboardEvent) {
    const last = series.length - 1;
    const to = { ArrowLeft: Math.max(0, (active ?? last + 1) - 1), ArrowRight: Math.min(last, (active ?? last - 1) + 1), Home: 0, End: last }[event.key];
    if (to === undefined) {
      if (event.key === 'Escape') setActive(null);
      return;
    }
    event.preventDefault();
    setActive(to);
  }

  return (
    <figure
      ref={boxRef}
      tabIndex={0}
      role="group"
      aria-label={`Price history of ${name}`}
      aria-describedby={hintId}
      onKeyDown={step}
      onBlur={() => setActive(null)}
      className="relative rounded border-t border-white/10 pt-group text-xs tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-violet-300"
    >
      <p id={hintId} className="sr-only">Use the left and right arrow keys to read each point, or open the table below.</p>
      <div aria-hidden className="flex justify-between gap-group text-sm text-zinc-400"><span>Median sale price</span></div>
      {/* Keeps the height while the width is measured. */}
      <div style={{ height: PRICE_HEIGHT + SOLD_HEIGHT + 60 }}>
        {width > 0 && (
          <svg
            width={width}
            height={PRICE_HEIGHT + SOLD_HEIGHT + 60}
            aria-hidden
            className="touch-pan-y"
            onPointerMove={follow}
            onPointerDown={follow}
            onPointerLeave={() => setActive(null)}
          >
            {ticks.map((tick) => (
              <g key={tick}>
                <line x1={0} x2={plot} y1={y(tick)} y2={y(tick)} className="stroke-white/10" />
                <text x={width} y={y(tick) + 4} textAnchor="end" className="fill-zinc-400">{formatPrice(tick, currency)}</text>
              </g>
            ))}
            <path d={path} fill="none" strokeWidth={2} strokeLinejoin="round" className="stroke-violet-300" />
            {series.length <= DOTS_UP_TO && series.map((entry) => (
              <circle key={entry.day} cx={x(entry.day)} cy={y(entry.cents)} r={3} className="fill-violet-300" />
            ))}

            <text x={0} y={PRICE_HEIGHT + 24} className="fill-zinc-400 text-sm">Copies sold {per}</text>
            {series.map((entry) => {
              const height = Math.max(1, (entry.sold / mostSold) * SOLD_HEIGHT);
              return (
                <rect
                  key={entry.day}
                  x={x(entry.day) - barWidth / 2}
                  y={PRICE_HEIGHT + 34 + SOLD_HEIGHT - height}
                  width={barWidth}
                  height={height}
                  className={point === entry ? 'fill-violet-300' : 'fill-zinc-600'}
                />
              );
            })}
            <text x={width} y={PRICE_HEIGHT + 42} textAnchor="end" className="fill-zinc-400">{mostSold.toLocaleString('en-US')}</text>

            {dates.map((day, index) => (
              <text
                key={index}
                x={x(day)}
                y={PRICE_HEIGHT + SOLD_HEIGHT + 54}
                textAnchor={index === 0 ? 'start' : index === dates.length - 1 ? 'end' : 'middle'}
                className="fill-zinc-400"
              >
                {dateLabel(day, span > 300)}
              </text>
            ))}

            {point && (
              <>
                <line x1={x(point.day)} x2={x(point.day)} y1={TOP} y2={PRICE_HEIGHT + 34 + SOLD_HEIGHT} className="stroke-white/40" />
                <circle cx={x(point.day)} cy={y(point.cents)} r={5} strokeWidth={2} className="fill-violet-300 stroke-zinc-950" />
              </>
            )}
          </svg>
        )}
      </div>
      {point && (
        <div
          aria-live="polite"
          className="pointer-events-none absolute top-0 rounded-lg border border-zinc-700 bg-zinc-900 px-item py-item-y text-sm whitespace-nowrap text-zinc-300"
          style={x(point.day) < plot / 2 ? { left: x(point.day) + 12 } : { right: width - x(point.day) + 12 }}
        >
          <span className="block font-semibold text-white"><Price cents={point.cents} /></span>
          <span className="block">{point.sold.toLocaleString('en-US')} sold</span>
          <span className="block text-zinc-400">{bucketLabel(point.day, bucketDays)}</span>
        </div>
      )}
    </figure>
  );
}
