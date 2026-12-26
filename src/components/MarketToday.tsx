import type { ReactNode } from 'react';
import Link from 'next/link';
import SkinImage from '@/components/SkinImage';
import { Skeleton } from '@/components/ui/skeleton';
import { type ExploreRow, type ExploreSort, discountOf, exploreSkins } from '@/lib/explore';
import { formatPrice, formatSignedPercent, formatSignedPrice } from '@/lib/format';
import { skinHref } from '@/lib/slug';
import { getTradeupLeaderboard } from '@/lib/tradeup';
import { contractHref } from '@/lib/tradeup/build-url';
import type { Catalog } from '@/lib/tradeup/catalog';
import { contractMakeup, contractName } from '@/lib/tradeup/describe';
import { getCatalog } from '@/lib/tradeup/catalog-db';
import type { TradeupLeaderboardEntry } from '@/lib/tradeup/types';

const ROWS = 4;
// Shorter windows show fewer rows, so the lists still fit under the search. The set
// heights leave room for one name that wraps, so it doesn't move the search.
// Lines go above rows, not below (divide-y), so hiding the last row hides its line.
const LIST = '*:border-white/10 [&>*+*]:border-t lg:min-h-72 lg-medium:min-h-56 lg-medium:[&>:nth-child(4)]:hidden lg-short:min-h-40 lg-short:[&>:nth-child(3)]:hidden';

function top(catalog: Catalog, sort: ExploreSort): ExploreRow[] {
  return exploreSkins(catalog, { query: '', weapon: '', rarity: '', wear: '', kind: 'normal', minCents: null, maxCents: null, sort }).slice(0, ROWS);
}

// The other skins of a mix go on the second line, so a row stays two lines tall.
function contractRow(entry: TradeupLeaderboardEntry): { name: string; detail: string } {
  const { quantity, name, rest } = contractName(entry);
  return {
    name: `${quantity}× ${name}`,
    detail: `${rest ? `+ ${rest}` : contractMakeup(entry)}, ${entry.cost_checked ? '' : 'about '}${formatPrice(entry.total_cost_cents)}`,
  };
}

// Three things worth a look right now. The home page works without them, so a
// database that doesn't answer leaves them out instead of breaking it.
export default async function MarketToday() {
  const data = await Promise.all([getCatalog(), getTradeupLeaderboard({ limit: 100 })]).catch((error) => {
    console.error('[home] market data unavailable', error);
    return null;
  });
  if (!data) return null;
  const [catalog, { entries }] = data;
  const positive = entries.filter((entry) => entry.ev_cents > 0);
  // Only a cost read from the actual listings backs up "pays".
  const checked = positive.filter((entry) => entry.cost_checked);
  const contracts = (checked.length > 0 ? checked : positive).slice(0, ROWS);
  const cheap = top(catalog, 'discount');
  const rising = top(catalog, 'rising');
  if (contracts.length + cheap.length + rising.length === 0) return null;

  return (
    <div className="panel grid w-full max-w-6xl divide-white/10 text-left max-lg:divide-y lg:auto-cols-fr lg:grid-flow-col lg:divide-x">
      <Column title={checked.length > 0 ? 'Trade ups that pay' : 'Best trade ups'} more="/tradeups" moreLabel="All trade ups" isEmpty={contracts.length === 0}>
        {contracts.map((entry) => (
          <Row key={entry.id} href={contractHref(entry)} image={entry.inputs[0].image_url} {...contractRow(entry)} figure={formatSignedPrice(entry.ev_cents)} note="on average" />
        ))}
      </Column>
      <Column title="Below usual price" more="/skins?sort=discount" moreLabel="All below usual" isEmpty={cheap.length === 0}>
        {cheap.map(({ item, variant }) => (
          <Row key={item.key} href={skinHref(item.name)} image={item.imageUrl} name={item.name} detail={`${variant.wear}, usually ${formatPrice(variant.saleCents)}`} figure={`${Math.round((discountOf(variant) ?? 0) * 100)}% below`} note={formatPrice(variant.listingCents)} />
        ))}
      </Column>
      <Column title="Rising this month" more="/skins?sort=rising" moreLabel="All rising" isEmpty={rising.length === 0}>
        {rising.map(({ item, variant }) => (
          <Row key={item.key} href={skinHref(item.name)} image={item.imageUrl} name={item.name} detail={variant.wear} figure={formatSignedPercent(variant.change30d ?? 0)} note={formatPrice(variant.saleCents)} />
        ))}
      </Column>
    </div>
  );
}

// Stands in for the three lists, so the page keeps its length when they arrive.
export function MarketTodaySkeleton() {
  return (
    <div role="status" aria-label="Loading today’s market" className="panel grid w-full max-w-6xl divide-white/10 max-lg:divide-y lg:grid-cols-3 lg:divide-x">
      {Array.from({ length: 3 }, (_, column) => (
        <div key={column} className="space-y-related p-panel">
          <div className="flex h-11 items-center"><Skeleton className="h-5 w-40" /></div>
          <div className={LIST}>
            {Array.from({ length: ROWS }, (_, row) => <div key={row} className="py-item"><Skeleton className="h-[42px] w-full" /></div>)}
          </div>
        </div>
      ))}
    </div>
  );
}

function Column({ title, more, moreLabel, isEmpty, children }: { title: string; more: string; moreLabel: string; isEmpty: boolean; children: ReactNode }) {
  if (isEmpty) return null;
  return (
    <section className="flex min-w-0 flex-col gap-related p-panel">
      <div className="flex items-center justify-between gap-related">
        <h2 className="text-base font-medium text-white">{title}</h2>
        <Link href={more} className="text-action inline-flex min-h-11 items-center text-sm">{moreLabel}</Link>
      </div>
      <ul className={LIST}>{children}</ul>
    </section>
  );
}

function Row({ href, image, name, detail, figure, note }: { href: string; image: string | null; name: string; detail: string; figure: string; note: string }) {
  return (
    <li>
      <Link href={href} prefetch={false} className="group/row flex items-center gap-related py-item text-sm text-zinc-400 tabular-nums">
        <SkinImage src={image} width={56} height={42} />
        <span className="min-w-0 flex-1">
          <span className="block font-medium text-white group-hover/row:underline">{name}</span>
          <span className="block">{detail}</span>
        </span>
        <span className="shrink-0 text-right"><span className="block font-medium text-green-400">{figure}</span>{note}</span>
      </Link>
    </li>
  );
}
