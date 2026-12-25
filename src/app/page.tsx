import SearchBar from '@/components/SearchBar';
import { ScrambleText } from '@/components/ScrambleText';

export default function Home() {
  return (
    <section className="flex flex-1 flex-col items-center justify-center px-page pt-region pb-[calc(var(--space-region)*2)] text-center">
      <h1 className="text-[clamp(3.75rem,15vw,6.5rem)] leading-none tracking-tight text-white">
        <ScrambleText text="Skin" speed={80} /><span className="text-violet-300"><ScrambleText text="Fast" speed={80} /></span>
      </h1>
      <p className="mt-related mb-section text-base text-balance text-zinc-200 sm:text-xl">
        <ScrambleText text="CS2 skin prices & tradeups" />
      </p>
      <SearchBar showExamples />
    </section>
  );
}
