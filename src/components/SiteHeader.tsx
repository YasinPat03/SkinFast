'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronsRight } from '@keyline-icons/react/sharp/icons/chevrons-right';
import { Menu } from '@keyline-icons/react/sharp/icons/menu';
import { X } from '@keyline-icons/react/sharp/icons/x';
import CurrencyPicker from '@/components/CurrencyPicker';
import SearchBar from '@/components/SearchBar';

const LINKS = [
  { href: '/skins', label: 'Skins' },
  { href: '/cases', label: 'Cases' },
  { href: '/collections', label: 'Collections' },
  { href: '/tradeups', label: 'Trade ups' },
  { href: '/tradeups/build', label: 'Builder' },
  { href: '/guides', label: 'Guides' },
];

export default function SiteHeader() {
  const pathname = usePathname();
  // The home page has its own, larger search.
  const isHome = pathname === '/';
  // The longest match wins: the builder lives under /tradeups.
  const current = LINKS.filter(({ href }) => pathname === href || pathname.startsWith(`${href}/`)).at(-1)?.href;

  return (
    <header className="fixed inset-x-0 top-0 z-50 h-(--header-height) border-b border-white/10 bg-zinc-950 px-page">
      <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-sibling lg:gap-section">
        <Link href="/" aria-label="SkinFast home" className="flex h-11 shrink-0 items-center gap-bound text-white hover:text-violet-200">
          <ChevronsRight className="size-7 text-violet-300" strokeWidth={3} />
          <span translate="no" className={`font-pixel text-pixel-1 ${isHome ? '' : 'max-sm:hidden'}`}>SkinFast</span>
        </Link>
        {!isHome && <SearchBar variant="header" />}
        <div className="flex items-center gap-group max-lg:hidden">
          <nav aria-label="Main">
            <ul className="flex gap-group">
              {LINKS.map(({ href, label }) => (
                <li key={href}>
                  <Link
                    href={href}
                    aria-current={current === href ? 'page' : undefined}
                    className="flex h-11 items-center text-sm font-medium whitespace-nowrap text-zinc-300 underline-offset-8 hover:text-white aria-[current=page]:text-white aria-[current=page]:underline aria-[current=page]:decoration-violet-300 aria-[current=page]:decoration-2"
                  >
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <CurrencyPicker variant="header" />
        </div>
        {/* Following a link closes it. */}
        <MobileMenu key={pathname} current={current} />
      </div>
    </header>
  );
}

function MobileMenu({ current }: { current: string | undefined }) {
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setIsOpen(false);
      buttonRef.current?.focus();
    };
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setIsOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [isOpen]);

  return (
    <div ref={rootRef} className="lg:hidden">
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={isOpen}
        aria-controls="site-menu"
        aria-label="Menu"
        onClick={() => setIsOpen((open) => !open)}
        className="grid size-11 place-items-center rounded-lg text-zinc-300 hover:bg-white/5 hover:text-white"
      >
        {isOpen ? <X className="size-6" /> : <Menu className="size-6" />}
      </button>
      <nav id="site-menu" aria-label="Main" hidden={!isOpen} className="absolute inset-x-0 top-full border-b border-white/10 bg-zinc-950 px-page py-item">
        <ul>
          {LINKS.map(({ href, label }) => (
            <li key={href}>
              <Link href={href} aria-current={current === href ? 'page' : undefined} className="flex min-h-11 items-center text-base font-medium text-zinc-200 aria-[current=page]:text-violet-300">{label}</Link>
            </li>
          ))}
        </ul>
        <div className="mt-item-y border-t border-white/10 pt-item"><CurrencyPicker variant="menu" /></div>
      </nav>
    </div>
  );
}
