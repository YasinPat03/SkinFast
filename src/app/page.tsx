import type { Metadata } from 'next';
import { Suspense } from 'react';
import JsonLd from '@/components/JsonLd';
import MarketToday, { MarketTodaySkeleton } from '@/components/MarketToday';
import SearchBar from '@/components/SearchBar';
import { ScrambleText } from '@/components/ScrambleText';
import { SITE_NAME, SITE_URL, pageMetadata } from '@/lib/page-metadata';

// Rendered per request so a build never needs the database; see sitemap.ts.
export const dynamic = 'force-dynamic';

export const metadata: Metadata = pageMetadata({
  title: 'CS2 Skin Prices and Trade Up Calculator',
  description: 'Look up any CS2 skin’s price and history, find the trade ups that still pay after Steam’s fees, and see what every case gives back.',
  path: '/',
});

export default function Home() {
  return (
    <div className="flex flex-1 flex-col items-center gap-section px-page pb-region">
      <JsonLd data={{ '@type': 'WebSite', name: SITE_NAME, alternateName: 'skinfast.app', url: `${SITE_URL}/` }} />
      {/* On wide screens it takes the height the lists leave, so they are in view from the start.
          Their placeholder is as tall as they are, so the search doesn't move when they arrive. */}
      <section className="flex min-h-[60dvh] w-full flex-col items-center justify-center py-region text-center lg:min-h-0 lg:flex-1 lg:py-related lg-short:py-0">
        <h1 className="font-pixel text-pixel-2 text-white min-[22rem]:text-pixel-3 sm:text-pixel-4 lg-short:text-pixel-3">
          <ScrambleText text="Skin" speed={80} /><span className="text-violet-300"><ScrambleText text="Fast" speed={80} /></span>
        </h1>
        <p className="mt-related mb-section text-base font-medium text-balance text-white sm:text-xl">
          CS2 skin prices & trade ups
        </p>
        <SearchBar variant="hero" />
      </section>
      {/* The search is there at once; this follows when it is ready. */}
      <Suspense fallback={<MarketTodaySkeleton />}><MarketToday /></Suspense>
    </div>
  );
}
