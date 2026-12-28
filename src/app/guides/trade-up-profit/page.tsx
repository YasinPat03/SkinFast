import type { Metadata } from 'next';
import Link from 'next/link';
import GuidePage, { GuideSection, GuideTable } from '@/components/GuidePage';
import Price from '@/components/Price';
import { formatShare } from '@/lib/format';
import { guideHref, guideOf } from '@/lib/guides';
import { buyerPays, sellerReceives } from '@/lib/market/fees';
import { pageMetadata } from '@/lib/page-metadata';

const guide = guideOf('trade-up-profit');

export const metadata: Metadata = pageMetadata({
  title: 'Are CS2 Trade Ups Profitable? 2,348 Checked',
  description: guide.description,
  path: guideHref(guide.slug),
});

const SALES = [3, 10, 100, 1000, 10000];
const COST = 2000;

export default function TradeUpProfit() {
  return (
    <GuidePage
      guide={guide}
      answer={<p>In December 2026 we checked 2,348 contracts that work with any float. 124 looked profitable at first. After Steam’s fees, 17 still were. These are the four things that make up the difference.</p>}
    >
      <GuideSection title="Steam takes about 13% of every sale">
        <p>The buyer pays your amount plus 15%: 5% for Steam and 10% for the game. Each fee is at least one cent, so cheap skins lose the most.</p>
        <GuideTable
          head={['Sells for', 'You keep', 'Share you keep']}
          rows={SALES.map((cents) => [<Price key="price" cents={cents} />, <Price key="kept" cents={sellerReceives(cents)} />, formatShare(sellerReceives(cents) / cents)])}
        />
        <p>If a contract costs <Price cents={COST} />, the result has to sell for <Price cents={buyerPays(COST)} /> before you break even.</p>
      </GuideSection>

      <GuideSection title="Ten copies cost more than ten times the first">
        <p>Every copy on Steam is its own listing. Buy the cheapest and the next one costs more.</p>
        <p>We read the real listings of 78 skins that go into contracts. In the middle case, a full contract cost 5% more than the lowest price suggests. For one in ten it was 19% more, and the worst was 94% more.</p>
        <p>One contract, ten R8 Revolver | Skull Crusher in Well-Worn, ranked second on our list with a 100% chance of profit. Its real listings turned that into a loss.</p>
      </GuideSection>

      <GuideSection title="One odd sale can make a skin look expensive">
        <p>An average of the last few sales is easy to fool. One buyer who overpaid is enough to make a contract look good.</p>
        <p>We compared rules by having them predict the next three days’ price. The average of the last five sales was 13.9% off. The middle of the last 15 sales, leaving out any over 60 days old, was 8.7% off, so that’s the one we use.</p>
      </GuideSection>

      <GuideSection title="Some results barely sell">
        <p>A price only helps if someone pays it. Skins that sell fewer than ten times a month are hard to price: even our best rule is about 18% off. You may also wait weeks for a buyer.</p>
      </GuideSection>

      <GuideSection title="What to check before you buy">
        <ol className="list-inside list-decimal space-y-related">
          <li>Add up the price of every copy, not ten times the cheapest.</li>
          <li>Take Steam’s fees off every result.</li>
          <li>Look at the chance of profit as well as the average. One rare, expensive result can carry a contract that nearly always loses.</li>
          <li>Check how often each result sells.</li>
          <li>Check the floats if the contract depends on them.</li>
        </ol>
        <p>SkinFast counts all of this. Where we haven’t read every listing yet, the cost is marked as an estimate.</p>
        <p className="flex flex-wrap gap-related">
          <Link href="/tradeups" className="primary-action">See the best trade ups</Link>
          <Link href="/tradeups/build" className="secondary-action">Check your own contract</Link>
        </p>
      </GuideSection>
    </GuidePage>
  );
}
