import SearchBar from '@/components/SearchBar';
import { ScrambleText } from '@/components/ScrambleText';

export default function Home() {
  return (
    <section className="flex flex-1 flex-col items-center justify-center px-page pt-region pb-[calc(var(--space-region)*2)] text-center">
      <h1 className="font-pixel text-pixel-2 text-white min-[22rem]:text-pixel-3 sm:text-pixel-4">
        <ScrambleText text="Skin" speed={80} /><span className="text-violet-300"><ScrambleText text="Fast" speed={80} /></span>
      </h1>
      <p className="mt-related mb-section text-base font-medium text-balance text-white sm:text-xl">
        CS2 skin prices & tradeups
      </p>
      <SearchBar variant="hero" />
    </section>
  );
}
