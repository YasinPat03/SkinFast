import type { Metadata } from 'next';
import Link from 'next/link';
import GuidePage, { GuideSection, GuideTable } from '@/components/GuidePage';
import { formatChance, formatPrice } from '@/lib/format';
import { guideHref, guideOf } from '@/lib/guides';
import { pageMetadata } from '@/lib/page-metadata';
import { KEY_CENTS, RARE_TIER, TIER_CHANCES, wearChances } from '@/lib/tradeup/cases';
import { RARITY_NAMES } from '@/lib/tradeup/rules';

const guide = guideOf('case-odds');

export const metadata: Metadata = pageMetadata({
  title: 'CS2 Case Odds: Chance of a Knife and Every Rarity',
  description: guide.description,
  path: guideHref(guide.slug),
});

const knife = TIER_CHANCES.get(RARE_TIER)!;
const perKnife = Math.round(1 / knife);
// Openings until the chance of at least one knife passes one half.
const evenOdds = Math.ceil(Math.log(0.5) / Math.log(1 - knife));
const dollars = (cents: number) => formatPrice(Math.round(cents / 100) * 100).replace('.00', '');
const oneIn = (chance: number) => (chance > 0.5 ? 'about 4 in 5' : `1 in ${Math.round(1 / chance).toLocaleString('en-US')}`);

export default function CaseOdds() {
  return (
    <GuidePage
      guide={guide}
      answer={<p>One case in {perKnife} holds a knife or gloves. About four in five give you a Mil-Spec skin, which is usually worth less than the key.</p>}
    >
      <GuideSection title="What are the odds of each rarity?">
        <GuideTable
          head={['Rarity', 'Chance', 'That is']}
          rows={[...TIER_CHANCES].map(([tier, chance]) => [tier === RARE_TIER ? 'Knife or gloves' : RARITY_NAMES[tier], `${(chance * 100).toFixed(2)}%`, oneIn(chance)])}
        />
        <p>Valve’s partner in China published these in 2017, because the law there requires it. They are the same for every case. Within a rarity, every skin is equally likely.</p>
        <p>One skin in ten is StatTrak, where the skin has that version.</p>
      </GuideSection>

      <GuideSection title="How many cases does a knife take?">
        <p>One in {perKnife} doesn’t mean you get one after {perKnife} cases. Every case starts from zero, so you can open far more and still have nothing.</p>
        <GuideTable
          head={['Cases opened', 'Chance of a knife or gloves', 'Spent on keys']}
          rows={[10, 50, 100, evenOdds, 500, 1000].map((count) => [count.toLocaleString('en-US'), formatChance(1 - (1 - knife) ** count), dollars(count * KEY_CENTS)])}
        />
        <p>It takes {evenOdds} cases to have an even chance. The keys alone cost {dollars(evenOdds * KEY_CENTS)}, and you still have to buy the cases.</p>
      </GuideSection>

      <GuideSection title="What wear will it have?">
        <p>Valve has never published this. These figures come from drops that players recorded, so they are the least certain part.</p>
        <GuideTable head={['Wear', 'Chance']} rows={[...wearChances(0, 1)].map(([wear, chance]) => [wear, formatChance(chance)])} />
        <p>They hold for skins that can have any float. A skin that only goes up to 0.50 comes out cleaner more often.</p>
      </GuideSection>

      <GuideSection title="Is any case worth opening?">
        <p>Not for the money. Of the first five cases we priced in December 2026, the best gave back 55% of what opening it costs, and the worst 21%. If you want one particular skin, it is nearly always cheaper to buy it.</p>
        <p className="flex flex-wrap gap-related">
          <Link href="/cases" className="primary-action">Compare every case</Link>
          <Link href="/skins" className="secondary-action">Look up a skin</Link>
        </p>
      </GuideSection>
    </GuidePage>
  );
}
