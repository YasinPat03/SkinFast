import type { Metadata } from 'next';
import Link from 'next/link';
import GuidePage, { GuideSection, GuideTable } from '@/components/GuidePage';
import { formatChance } from '@/lib/format';
import { guideHref, guideOf } from '@/lib/guides';
import { pageMetadata } from '@/lib/page-metadata';
import { RARITY_LADDER, RARITY_NAMES } from '@/lib/tradeup/rules';
import { WEARS, normalizeFloat, outputFloat, wearForFloat } from '@/lib/tradeup/float';

const guide = guideOf('how-trade-ups-work');

export const metadata: Metadata = pageMetadata({
  title: 'How CS2 Trade Ups Work: Odds, Floats and Knives',
  description: guide.description,
  path: guideHref(guide.slug),
});

// The example contract: copies from each collection, and what each can give.
const EXAMPLE = [
  { name: 'First collection', copies: 7, outcomes: 2 },
  { name: 'Second collection', copies: 3, outcomes: 3 },
];
const FLOAT = { input: 0.1, min: 0, max: 0.5, outMin: 0, outMax: 0.8 };
const position = normalizeFloat(FLOAT.input, FLOAT.min, FLOAT.max);
const result = outputFloat(position, FLOAT.outMin, FLOAT.outMax);

export default function HowTradeUpsWork() {
  return (
    <GuidePage
      guide={guide}
      answer={<p>You give up ten skins of one rarity and get one skin of the next rarity up. It comes from the same collections as the skins you put in. Five Covert skins give you a knife or gloves instead.</p>}
    >
      <GuideSection title="What can you put in?">
        <p>Ten skins of the same rarity. The rarities, from lowest to highest, are {RARITY_LADDER.map((id) => RARITY_NAMES[id]).join(', ')}.</p>
        <p>They can come from different collections and have different wears. StatTrak skins only go with other StatTrak skins, and the result is StatTrak too. Souvenir skins can go in with normal ones, but what comes out is always a normal skin.</p>
        <p>Knives, gloves and the Armory’s limited edition skins can’t go in.</p>
      </GuideSection>

      <GuideSection title="What can come out?">
        <p>Any skin that is one rarity higher and in the same collection as one of your ten. If a collection has nothing one rarity higher, its skins can’t be used.</p>
        <p>So the collection matters more than the skin. Two skins at the same price can lead to very different results. You can see what each one leads to on its <Link href="/collections" className="text-action">collection’s page</Link>.</p>
      </GuideSection>

      <GuideSection title="How are the odds worked out?">
        <p>Each skin you put in carries an equal share of the odds. That share is split evenly between everything its collection can give.</p>
        <p>Say you put in {EXAMPLE[0].copies} skins from a collection with {EXAMPLE[0].outcomes} possible results, and {EXAMPLE[1].copies} from one with {EXAMPLE[1].outcomes}:</p>
        <GuideTable
          head={['Skins from', 'Share of the odds', 'Possible results', 'Chance of each']}
          rows={EXAMPLE.map(({ name, copies, outcomes }) => [name, formatChance(copies / 10), String(outcomes), formatChance(copies / 10 / outcomes)])}
        />
        <p>Valve doesn’t publish this rule. It rests on testing by players since the update of October 2025.</p>
      </GuideSection>

      <GuideSection title="What float will the result have?">
        <p>Every skin has a lowest and a highest float. What counts is where each of your skins sits between its own two ends, from 0 to 1. The average of those ten positions decides where the result sits between its ends.</p>
        <p>A skin that goes from {FLOAT.min.toFixed(2)} to {FLOAT.max.toFixed(2)} with a float of {FLOAT.input.toFixed(2)} sits at {position.toFixed(2)}. If all ten sit there and the result can go from {FLOAT.outMin.toFixed(2)} to {FLOAT.outMax.toFixed(2)}, it comes out at {result.toFixed(2)}, which is {wearForFloat(result)}.</p>
        <GuideTable head={['Wear', 'Float']} rows={WEARS.map(({ name, min, max }) => [name, `${min.toFixed(2)} to ${max.toFixed(2)}`])} />
        <p>That is why one clean copy can make room for a worn one. This rule also comes from testing by players, not from Valve.</p>
      </GuideSection>

      <GuideSection title="How do you get a knife or gloves?">
        <p>Since 22 October 2025, five Covert skins give you a knife or gloves from the case those skins belong to. Five StatTrak Coverts always give a StatTrak knife, because gloves don’t come in StatTrak.</p>
        <p>We treat every knife or pair of gloves in the case as equally likely, and all phases of a Doppler as one result. Valve hasn’t confirmed that, and calculators disagree on it.</p>
      </GuideSection>

      <GuideSection title="Is a trade up worth it?">
        <p>Usually not, once you count Steam’s fees. <Link href={guideHref('trade-up-profit')} className="text-action">Most trade ups lose money</Link>, but a few pay.</p>
        <p className="flex flex-wrap gap-related">
          <Link href="/tradeups" className="primary-action">See the best trade ups</Link>
          <Link href="/tradeups/build" className="secondary-action">Work out your own</Link>
        </p>
      </GuideSection>
    </GuidePage>
  );
}
