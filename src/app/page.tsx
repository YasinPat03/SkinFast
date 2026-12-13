import SearchBar from '@/components/SearchBar';
import { GeistPixelSquare } from 'geist/font/pixel';

export default function Home() {
  return (
    <section className="flex flex-1 flex-col items-center justify-center px-4 pt-12 pb-[max(4rem,10svh)] text-center">
      <h1 className={`${GeistPixelSquare.className} text-[clamp(3.75rem,15vw,6.5rem)] leading-none tracking-tight text-white`}>
        Skin<span className="text-violet-300">Fast</span>
      </h1>
      <p className="mt-3 mb-8 text-base text-balance text-zinc-200 sm:text-xl">
        CS2 skin prices and tradeup calculator
      </p>
      <SearchBar showExamples />
    </section>
  );
}
