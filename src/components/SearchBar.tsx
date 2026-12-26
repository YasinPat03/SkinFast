'use client';

import { type KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { LoaderCircle } from '@keyline-icons/react/sharp/icons/loader-circle';
import { Search } from '@keyline-icons/react/sharp/icons/search';
import { X } from '@keyline-icons/react/sharp/icons/x';
import SkinImage from '@/components/SkinImage';
import { rarityTextColor } from '@/lib/skin-display';
import { skinHref } from '@/lib/slug';

interface SearchResult {
  id: string;
  name: string;
  rarity_id: string;
  rarity_name: string;
  image_url: string | null;
  // Whether this is the page under the skin's name, or one phase of it.
  is_main?: boolean;
}

const hrefOf = ({ id, name, is_main }: SearchResult) => (is_main ? skinHref(name) : `/skin/${id}`);

interface SearchResponse {
  query: string;
  skins: SearchResult[];
  failed: boolean;
}

const EXAMPLES = ['Redline', 'Doppler', 'Fade'];
const RECENT_KEY = 'skinfast:recent';
const RECENT_LIMIT = 5;

function readRecent(): SearchResult[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(stored) ? stored.filter((skin) => typeof skin?.id === 'string' && typeof skin?.name === 'string') : [];
  } catch {
    return [];
  }
}

function saveRecent({ id, name, rarity_id, rarity_name, image_url, is_main }: SearchResult) {
  try {
    const others = readRecent().filter((skin) => skin.id !== id);
    localStorage.setItem(RECENT_KEY, JSON.stringify([{ id, name, rarity_id, rarity_name, image_url, is_main }, ...others].slice(0, RECENT_LIMIT)));
  } catch {
    // Storage can be blocked; search works without it.
  }
}

// Follows the ARIA combobox pattern: focus stays in the field, arrow keys move
// the highlighted option, and every option is a real link.
export default function SearchBar({ variant }: { variant: 'hero' | 'header' }) {
  const hero = variant === 'hero';
  const [query, setQuery] = useState('');
  const [response, setResponse] = useState<SearchResponse | null>(null);
  const [recent, setRecent] = useState<SearchResult[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [retryCount, setRetryCount] = useState(0);
  // Enter pressed before the results arrived: open the best match once they do.
  const openFirst = useRef(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const id = useId();

  const term = query.trim();
  const searching = term.length >= 2;
  const settled = response?.query === term;
  const isLoading = searching && !settled;
  // The previous matches stay up while the next ones load, so the list never blinks.
  const skins = searching ? (response?.skins ?? []) : term ? [] : recent;
  const showList = isOpen && skins.length > 0;
  const showMessage = isOpen && searching && settled && skins.length === 0;

  useEffect(() => {
    function focusSearch(event: globalThis.KeyboardEvent) {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey ||
          document.activeElement?.matches('input, textarea, select, [contenteditable]')) return;
      event.preventDefault();
      inputRef.current?.focus();
      setIsOpen(true);
    }
    document.addEventListener('keydown', focusSearch);
    return () => document.removeEventListener('keydown', focusSearch);
  }, []);

  // Searching is all there is to do on the home page. Touch devices are left
  // alone: focusing there would throw up the keyboard.
  useEffect(() => {
    if (hero && window.matchMedia('(pointer: fine)').matches) inputRef.current?.focus({ preventScroll: true });
  }, [hero]);

  useEffect(() => {
    if (term.length < 2) return;

    const controller = new AbortController();
    const timeout = setTimeout(async () => {
      let next: SearchResponse;
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(term)}`, { signal: controller.signal });
        if (!res.ok) throw new Error('Search request failed');
        const data: unknown = await res.json();
        if (!Array.isArray(data)) throw new Error('Invalid search response');
        next = { query: term, skins: data, failed: false };
      } catch {
        next = { query: term, skins: [], failed: true };
      }
      if (controller.signal.aborted) return;
      if (openFirst.current && next.skins[0]) {
        openFirst.current = false;
        saveRecent(next.skins[0]);
        setQuery('');
        setResponse(null);
        setIsOpen(false);
        router.push(hrefOf(next.skins[0]));
        return;
      }
      setResponse(next);
      setActive(next.skins.length > 0 ? 0 : -1);
    }, 200);

    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [term, retryCount, router]);

  useEffect(() => {
    function handleClickOutside(event: PointerEvent) {
      if (!containerRef.current?.contains(event.target as Node)) setIsOpen(false);
    }
    document.addEventListener('pointerdown', handleClickOutside);
    return () => document.removeEventListener('pointerdown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (active >= 0) document.getElementById(`${id}-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [active, id]);

  function changeQuery(value: string) {
    openFirst.current = false;
    setQuery(value);
    setIsOpen(true);
    if (value.trim().length < 2) {
      setResponse(null);
      setActive(-1);
    }
  }

  function handleVisit(skin: SearchResult) {
    saveRecent(skin);
    setQuery('');
    setResponse(null);
    setActive(-1);
    setIsOpen(false);
    inputRef.current?.blur();
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (skins.length === 0) return;
      event.preventDefault();
      setIsOpen(true);
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((current) => (current < 0 ? (step > 0 ? 0 : skins.length - 1) : (current + step + skins.length) % skins.length));
    } else if (event.key === 'Enter') {
      if (isLoading) {
        openFirst.current = true;
        return;
      }
      const skin = isOpen ? skins[active] : undefined;
      if (!skin) return;
      event.preventDefault();
      if (event.metaKey || event.ctrlKey) {
        window.open(hrefOf(skin), '_blank', 'noopener');
        return;
      }
      handleVisit(skin);
      router.push(hrefOf(skin));
    } else if (event.key === 'Escape') {
      if (isOpen && (showList || showMessage)) setIsOpen(false);
      else changeQuery('');
    } else if (event.key === 'Tab') {
      setIsOpen(false);
    }
  }

  return (
    <div ref={containerRef} className={`relative z-40 w-full ${hero ? 'max-w-2xl' : 'max-w-xl flex-1'}`}>
      <div className="relative">
        <span aria-hidden className={`pointer-events-none absolute inset-y-0 left-0 grid place-items-center text-violet-300 ${hero ? 'w-14' : 'w-11'}`}>
          {isLoading ? <LoaderCircle className="size-5 motion-safe:animate-spin" /> : <Search className="size-5" />}
        </span>
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-label="Search skins"
          aria-expanded={showList}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={showList && active >= 0 ? `${id}-${active}` : undefined}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          enterKeyHint="go"
          value={query}
          onChange={(event) => changeQuery(event.target.value)}
          // Focus alone never opens the list: the home page focuses the field on
          // load, and browsers do it again on returning to the tab.
          onFocus={() => setRecent(readRecent())}
          onClick={() => setIsOpen(true)}
          onKeyDown={handleKeyDown}
          placeholder={hero ? 'Try “ak redline” or “karambit”…' : 'Search skins…'}
          className={`w-full rounded-xl border bg-zinc-950 text-base text-white outline-none placeholder:text-zinc-400 hover:border-violet-300/60 focus:border-violet-300 focus:ring-3 focus:ring-violet-300/25 ${
            hero ? 'h-16 border-violet-200/40 pr-[calc(var(--space-region)*1.5)] pl-[calc(var(--space-region)*1.5)] sm:text-lg' : 'h-11 border-zinc-700 pr-[calc(var(--space-region)*1.25)] pl-[calc(var(--space-region)*1.25)]'
          }`}
        />
        {query ? (
          <button
            type="button"
            aria-label="Clear search"
            className={`absolute inset-y-0 right-0 grid place-items-center text-zinc-300 hover:text-white ${hero ? 'w-14' : 'w-11'}`}
            onClick={() => { changeQuery(''); inputRef.current?.focus(); }}
          >
            <X className="size-5" />
          </button>
        ) : (
          <kbd aria-hidden className={`pointer-events-none absolute inset-y-0 my-auto hidden size-6 place-items-center rounded border border-white/15 font-sans text-sm text-zinc-400 pointer-fine:grid ${hero ? 'right-4' : 'right-3'}`}>/</kbd>
        )}
      </div>

      <p role="status" className="sr-only">
        {isLoading ? 'Searching…' : isOpen && searching && settled && !response?.failed ? `${skins.length} skins found` : ''}
      </p>

      {showMessage && (
        <div className={`panel absolute z-10 bg-zinc-950 mt-related flex w-full flex-wrap items-center gap-x-related px-card py-item-y text-left text-sm text-zinc-200 ${hero ? '' : 'max-sm:fixed max-sm:inset-x-page max-sm:w-auto'}`}>
          {response?.failed ? (
            <>
              <span>Search didn’t respond.</span>
              <button type="button" onClick={() => { setResponse(null); setRetryCount((count) => count + 1); }} className="text-action min-h-11">
                Search again
              </button>
            </>
          ) : (
            <span className="py-item-y">No skins match “{term}”. Try a weapon and part of the finish, like “awp asi”.</span>
          )}
        </div>
      )}

      <div
        hidden={!showList}
        className={`panel absolute z-10 bg-zinc-950 mt-related w-full overflow-hidden text-left shadow-2xl shadow-black/60 ${hero ? '' : 'max-sm:fixed max-sm:inset-x-page max-sm:w-auto'}`}
      >
        {!searching && <p id={`${id}-recent`} className="px-card pt-item text-sm text-zinc-400">Recently viewed</p>}
        <div
          id={`${id}-list`}
          role="listbox"
          aria-label={searching ? 'Matching skins' : 'Recently viewed skins'}
          className={`overflow-y-auto overscroll-contain p-menu ${hero ? 'max-h-[min(24rem,36dvh)]' : 'max-h-[min(30rem,60dvh)]'}`}
        >
          {skins.map((skin, index) => (
            <Link
              key={skin.id}
              id={`${id}-${index}`}
              role="option"
              aria-selected={index === active}
              tabIndex={-1}
              prefetch={false}
              href={hrefOf(skin)}
              onPointerMove={() => setActive(index)}
              onClick={(event) => { if (!event.metaKey && !event.ctrlKey && !event.shiftKey) handleVisit(skin); }}
              className="flex items-center gap-sibling rounded-lg px-item py-item-y text-sm aria-selected:bg-violet-300/15"
            >
              <SkinImage src={skin.image_url} width={52} height={36} />
              <span className="min-w-0 flex-1 text-white">{skin.name}</span>
              <span className="shrink-0" style={{ color: rarityTextColor(skin.rarity_id) }}>{skin.rarity_name}</span>
            </Link>
          ))}
        </div>
      </div>

      {hero && (
        <div role="group" aria-label="Example searches" className={`mt-related flex items-center justify-center text-sm ${showList || showMessage ? 'invisible' : ''}`}>
          {EXAMPLES.map((example) => (
            <button
              key={example}
              type="button"
              className="min-h-11 px-control font-medium text-white underline decoration-white/50 underline-offset-4 hover:decoration-white"
              onClick={() => { changeQuery(example); inputRef.current?.focus(); }}
            >
              {example}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
