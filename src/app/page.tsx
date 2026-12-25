import { Suspense } from 'react';
import MarketToday, { MarketTodaySkeleton } from '@/components/MarketToday';
import SearchBar from '@/components/SearchBar';
import { ScrambleText } from '@/components/ScrambleText';

// Rendered per request so a build never needs the database; see sitemap.ts.
export const dynamic = 'force-dynamic';

export default function Home() {
  return (
    <div className="flex flex-1 flex-col items-center gap-section px-page pb-region">
      {/* A set height, so the search doesn't move when the figures below arrive. */}
      <section className="flex min-h-[60dvh] w-full flex-col items-center justify-center py-region text-center">
        <h1 className="font-pixel text-pixel-2 text-white min-[22rem]:text-pixel-3 sm:text-pixel-4">
          <ScrambleText text="Skin" speed={80} /><span className="text-violet-300"><ScrambleText text="Fast" speed={80} /></span>
        </h1>
        <p className="mt-related mb-section text-base font-medium text-balance text-white sm:text-xl">
          CS2 skin prices & tradeups
        </p>
        <SearchBar variant="hero" />
      </section>
      {/* The search is there at once; this follows when it is ready. */}
      <Suspense fallback={<MarketTodaySkeleton />}><MarketToday /></Suspense>
    </div>
  );
}
