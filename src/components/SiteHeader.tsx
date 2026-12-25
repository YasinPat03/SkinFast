'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronsRight } from '@keyline-icons/react/sharp/icons/chevrons-right';
import SearchBar from '@/components/SearchBar';

export default function SiteHeader() {
  const pathname = usePathname();
  // The home page has its own, larger search.
  const isHome = pathname === '/';
  const onTradeups = pathname === '/tradeups';

  return (
    <header className="fixed inset-x-0 top-0 z-50 h-(--header-height) border-b border-white/10 bg-zinc-950 px-page">
      <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-sibling sm:gap-section">
        <Link href="/" aria-label="SkinFast home" className="flex h-11 shrink-0 items-center gap-bound text-white hover:text-violet-200">
          <ChevronsRight className="size-7 text-violet-300" strokeWidth={3} />
          <span translate="no" className={`font-pixel text-pixel-1 ${isHome ? '' : 'max-sm:hidden'}`}>SkinFast</span>
        </Link>
        {!isHome && <SearchBar variant="header" />}
        <nav aria-label="Main">
          <Link
            href="/tradeups"
            aria-current={onTradeups ? 'page' : undefined}
            className="flex h-11 items-center text-sm font-medium whitespace-nowrap text-zinc-300 underline-offset-8 hover:text-white aria-[current=page]:text-white aria-[current=page]:underline aria-[current=page]:decoration-violet-300 aria-[current=page]:decoration-2"
          >
            <span className="max-sm:hidden">Best&nbsp;</span>
            <span className="max-sm:capitalize">tradeups</span>
          </Link>
        </nav>
      </div>
    </header>
  );
}
