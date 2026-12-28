import type { Metadata } from 'next';
import Link from 'next/link';
import CaseMethod from '@/components/CaseMethod';
import Price from '@/components/Price';
import SkinImage from '@/components/SkinImage';
import { casesOf } from '@/lib/explore';
import { formatChance, formatShare } from '@/lib/format';
import { pageMetadata } from '@/lib/page-metadata';
import { slugOf } from '@/lib/slug';
import { caseValue } from '@/lib/tradeup/cases';
import { getCatalog } from '@/lib/tradeup/catalog-db';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = pageMetadata({
  title: 'CS2 Cases Ranked by What You Get Back',
  description: 'Every CS2 case ranked by how much of your money you get back on average, after Steam’s fees and with today’s prices.',
  path: '/cases',
});

export default async function CasesPage() {
  const cases = casesOf(await getCatalog())
    .map((box) => ({ box, value: caseValue(box) }))
    .sort((a, b) => (b.value.returnShare ?? -1) - (a.value.returnShare ?? -1) || a.box.name.localeCompare(b.box.name));
  const priced = cases.filter(({ value }) => value.returnShare != null);
  const allLose = priced.length === cases.length && priced.every(({ value }) => value.returnShare! < 1);

  return (
    <div className="flex flex-1 flex-col items-center p-page">
      <div className="panel w-full max-w-6xl overflow-clip">
        <div className="space-y-related p-panel">
          <h1 className="font-pixel text-pixel-1 text-white">CS2 cases</h1>
          <p className="max-w-prose text-base text-pretty text-zinc-300">
            {allLose ? 'Every case loses you money on average. These lose the least first.' : 'Ranked by how much of your money comes back on average.'} The key and Steam’s fees are counted.
          </p>
        </div>
        <div aria-hidden className="case-row border-y border-white/10 px-panel py-item-y text-sm text-zinc-400 max-lg:hidden">
          <span>Case</span>
          <span>Money back</span>
          <span className="text-right">Case and key</span>
          <span className="text-right">You get back</span>
          <span className="text-right">Come out ahead</span>
        </div>
        <ol className="divide-y divide-white/10 max-lg:border-t max-lg:border-white/10">
          {cases.map(({ box, value }) => (
            <li key={box.id}>
              <Link href={`/cases/${slugOf(box.name)}`} prefetch={false} className="group/row case-row px-panel py-item text-base text-white tabular-nums hover:bg-white/5 focus-visible:-outline-offset-2">
                <span className="flex min-w-0 items-center gap-sibling">
                  <SkinImage src={box.imageUrl} width={64} height={48} />
                  <span className="min-w-0 font-medium group-hover/row:underline">{box.name}</span>
                </span>
                <span className="flex items-center gap-related max-lg:order-last max-lg:col-span-full">
                  <span className="w-14 shrink-0 text-sm font-medium max-lg:w-20">
                    {value.returnShare == null ? '–' : formatShare(value.returnShare)}
                    <span className="sr-only"> of your money back</span>
                    {value.returnShare != null && <span aria-hidden className="font-normal text-zinc-300 lg:hidden"> back</span>}
                  </span>
                  <span aria-hidden className="relative flex h-2 w-full">
                    <span className="dither-fill absolute inset-0 text-zinc-600" />
                    <span className="relative bg-violet-300" style={{ width: `${Math.min(1, value.returnShare ?? 0) * 100}%` }} />
                  </span>
                  {value.profitChance != null && (
                    <span className="w-24 shrink-0 text-right text-sm text-zinc-300 lg:hidden"><span className="sr-only">Chance to come out </span>{formatChance(value.profitChance)} ahead</span>
                  )}
                </span>
                <span className="text-right max-lg:hidden"><span className="sr-only">Case and key </span>{value.costCents == null ? <span className="text-sm text-zinc-400">Not read yet</span> : <Price cents={value.costCents} />}</span>
                <span className="text-right">
                  <span className="sr-only">You get back </span><Price cents={Math.round(value.returnCents)} />
                  {value.costCents != null && <span className="block text-sm text-zinc-300 lg:hidden">of <Price cents={value.costCents} /></span>}
                </span>
                <span className="text-right text-zinc-300 max-lg:hidden"><span className="sr-only">Chance to come out ahead </span>{value.profitChance == null ? '–' : formatChance(value.profitChance)}</span>
              </Link>
            </li>
          ))}
        </ol>
        <CaseMethod />
      </div>
    </div>
  );
}
