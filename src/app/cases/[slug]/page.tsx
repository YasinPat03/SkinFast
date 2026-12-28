import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import CaseMethod from '@/components/CaseMethod';
import DitherGlow from '@/components/DitherGlow';
import Notice from '@/components/Notice';
import Price from '@/components/Price';
import SkinImage from '@/components/SkinImage';
import SkinTile, { TileGrid } from '@/components/SkinTile';
import { BreadcrumbJsonLd } from '@/components/JsonLd';
import { findCase, tiersOf } from '@/lib/explore';
import { formatChance, formatShare } from '@/lib/format';
import { pageMetadata } from '@/lib/page-metadata';
import { rarityColor, rarityTextColor } from '@/lib/skin-display';
import { skinHref, slugOf } from '@/lib/slug';
import type { Item } from '@/lib/tradeup/catalog';
import { getCatalog } from '@/lib/tradeup/catalog-db';
import { RARE_TIER, caseValue, dropValues } from '@/lib/tradeup/cases';

type Props = { params: Promise<{ slug: string }> };

const GOLD = 'rarity_contraband';

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const box = findCase(await getCatalog(), (await params).slug);
  if (!box) return { title: 'Case Not Found | SkinFast' };
  return pageMetadata({
    title: `${box.name}: Contents, Odds and Value`,
    description: `Everything in the ${box.name}, the odds of each skin, and how much of your money you get back on average after Steam’s fees.`,
    path: `/cases/${slugOf(box.name)}`,
    image: box.imageUrl ? { url: box.imageUrl, alt: box.name } : null,
  });
}

// "1 in 391"; the odds of one skin are easier to picture that way.
const oneIn = (chance: number) => `1 in ${Math.round(1 / chance).toLocaleString('en-US')}`;

export default async function CasePage({ params }: Props) {
  const box = findCase(await getCatalog(), (await params).slug);
  if (!box) notFound();

  const value = caseValue(box);
  const values = dropValues(box);
  const tierValue = new Map(value.tiers.map((tier) => [tier.tier, tier]));
  const byValue = (items: Item[]) => [...items].sort((a, b) => (values.get(b)?.averageCents ?? 0) - (values.get(a)?.averageCents ?? 0));
  const hasGloves = box.rare.some((item) => item.kind === 'glove');
  const hasKnives = box.rare.some((item) => item.kind === 'knife');
  const tiers = [
    { key: RARE_TIER, name: [hasKnives && 'Knives', hasGloves && 'Gloves'].filter(Boolean).join(' and '), color: GOLD, items: byValue(box.rare) },
    // A discontinued skin stays in the case's data without dropping any more.
    ...tiersOf(box.tiers).filter((tier) => tierValue.has(tier.rarityId)).map((tier) => ({ key: tier.rarityId, name: tier.name, color: tier.rarityId, items: byValue(tier.items) })),
  ].filter((tier) => (tierValue.get(tier.key)?.chance ?? 0) > 0);
  const lost = value.costCents == null ? null : value.costCents - value.returnCents;

  return (
    <div className="flex flex-1 flex-col items-center gap-section p-page">
      <BreadcrumbJsonLd trail={[{ name: 'Cases', path: '/cases' }, { name: box.name, path: `/cases/${slugOf(box.name)}` }]} />
      <div className="panel w-full max-w-6xl overflow-clip">
        {/* Laid out like a skin page: what it is on the left, what it's worth on the right. */}
        <div className="grid lg:grid-cols-2">
          <div className="space-y-group p-panel">
            <div className="relative -m-panel mb-0 grid place-items-center overflow-hidden p-panel">
              <DitherGlow color={rarityColor(GOLD)} strength={0.6} className="opacity-45" />
              <SkinImage src={box.imageUrl} alt={box.name} width={320} height={240} main className="relative h-auto w-full max-w-64 sm:max-w-xs" />
            </div>
            <h1 className="font-pixel text-pixel-1 text-balance text-white sm:text-pixel-2">{box.name}</h1>
            {lost == null ? (
              <p className="max-w-prose text-base text-pretty text-zinc-300">
                One opening gives you <Price cents={Math.round(value.returnCents)} /> back on average. We haven’t read this case’s price yet, so we can’t say what you lose.
              </p>
            ) : (
              <p className="max-w-prose text-base text-pretty text-zinc-300 tabular-nums">
                Opening one costs <Price cents={value.costCents} /> and gives you <Price cents={Math.round(value.returnCents)} /> back on average, so you {lost >= 0 ? 'lose' : 'gain'} <Price cents={Math.round(Math.abs(lost))} /> each time. Half of all openings give you <Price cents={value.medianCents} /> or less.
              </p>
            )}
            <dl className="grid grid-cols-2 gap-group text-sm tabular-nums [&_dd]:text-xl [&_dd]:font-semibold [&_dd]:text-white [&_dt]:text-zinc-400">
              <div><dt>Money back</dt><dd>{value.returnShare == null ? '–' : formatShare(value.returnShare)}</dd></div>
              <div><dt>Come out ahead</dt><dd>{value.profitChance == null ? '–' : formatChance(value.profitChance)}</dd></div>
            </dl>
          </div>

          <div className="border-white/10 p-panel max-lg:border-t lg:border-l">
            <h2 className="font-pixel text-pixel-1 text-balance text-white">Where the money comes from</h2>
            <table className="mt-group w-full text-sm tabular-nums">
              <thead className="border-b border-white/15 text-zinc-400">
                <tr>
                  <th scope="col" className="py-item-y text-left font-medium">Rarity</th>
                  <th scope="col" className="py-item-y pl-related text-right font-medium">Chance</th>
                  <th scope="col" className="py-item-y pl-related text-right font-medium">Worth</th>
                  <th scope="col" className="py-item-y pl-related text-right font-medium">Adds</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10 text-zinc-300">
                {tiers.map((tier) => {
                  const { chance, returnCents } = tierValue.get(tier.key)!;
                  return (
                    <tr key={tier.key}>
                      <th scope="row" className="py-item text-left font-medium text-white">
                        <span className="flex items-center gap-related"><span aria-hidden className="size-2 shrink-0" style={{ background: rarityColor(tier.color) }} />{tier.name}</span>
                      </th>
                      <td className="py-item pl-related text-right">{chance < 0.01 ? oneIn(chance) : formatChance(chance)}</td>
                      <td className="py-item pl-related text-right"><Price cents={Math.round(returnCents / chance)} /></td>
                      <td className="py-item pl-related text-right text-white"><Price cents={Math.round(returnCents)} /></td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="border-t border-white/15 text-white">
                <tr><th scope="row" colSpan={3} className="py-item text-left font-medium">You get back on average</th><td className="py-item text-right font-semibold"><Price cents={Math.round(value.returnCents)} /></td></tr>
              </tfoot>
            </table>
            {value.unpricedChance > 0.01 && (
              <div className="mt-related"><Notice><p>{formatChance(value.unpricedChance)} of drops have no recorded sale and count as nothing.</p></Notice></div>
            )}
          </div>
        </div>

        {tiers.map((tier) => (
          <section key={tier.key} aria-labelledby={tier.key}>
            <h2 id={tier.key} className="border-y border-white/10 px-panel py-item text-base font-medium" style={{ color: rarityTextColor(tier.color) }}>{tier.name}</h2>
            <TileGrid>
              {tier.items.map((item) => {
                const drop = values.get(item);
                return (
                  <SkinTile key={item.key} href={skinHref(item.name)} name={item.name} image={item.imageUrl} rarityId={tier.color}>
                    <span className="block text-base font-medium text-white">{drop ? <><Price cents={Math.round(drop.averageCents)} /> on average</> : 'No sales yet'}</span>
                    {drop && <span className="block text-zinc-400">{oneIn(tierValue.get(tier.key)!.chance / tier.items.length)}</span>}
                  </SkinTile>
                );
              })}
            </TileGrid>
          </section>
        ))}
        <CaseMethod />
      </div>
    </div>
  );
}
