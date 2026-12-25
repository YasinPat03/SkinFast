'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowUpRight, LoaderCircle, Search, X } from 'lucide-react';

interface SearchResult {
  id: string;
  name: string;
  weapon_name: string;
  pattern_name: string;
  rarity_id: string;
  rarity_name: string;
  image_url: string;
}

const RARITY_COLORS: Record<string, string> = {
  rarity_common_weapon: '#b0c3d9',
  rarity_uncommon_weapon: '#5e98d9',
  rarity_rare_weapon: '#4b69ff',
  rarity_mythical_weapon: '#8847ff',
  rarity_legendary_weapon: '#d32ce6',
  rarity_ancient_weapon: '#eb4b4b',
  rarity_ancient: '#eb4b4b',
  rarity_contraband: '#e4ae39',
};

export default function SearchBar({ showExamples = false }: { showExamples?: boolean }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey ||
          document.activeElement?.matches('input, textarea, select, [contenteditable]')) return;
      event.preventDefault();
      inputRef.current?.focus();
    }
    document.addEventListener('keydown', focusSearch);
    return () => document.removeEventListener('keydown', focusSearch);
  }, []);

  useEffect(() => {
    if (query.trim().length < 2) {
      return;
    }

    const controller = new AbortController();
    const timeout = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(query.trim())}`, {
          signal: controller.signal,
        });
        if (!res.ok) throw new Error('Search request failed');
        const data = await res.json();
        if (!Array.isArray(data)) throw new Error('Invalid search response');
        if (controller.signal.aborted) return;
        setResults(data);
      } catch {
        if (controller.signal.aborted) return;
        setResults([]);
        setError('Search is temporarily unavailable. Please try again.');
      } finally {
        if (!controller.signal.aborted) setIsLoading(false);
      }
    }, 300);

    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [query, retryCount]);

  // Close dropdown on outside click
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  function handleQueryChange(value: string) {
    setQuery(value);
    setResults([]);
    setError(null);
    setIsLoading(value.trim().length >= 2);
    setIsOpen(value.trim().length >= 2);
  }

  function retrySearch() {
    setError(null);
    setIsLoading(true);
    setRetryCount((count) => count + 1);
  }

  function handleSelect(skin: SearchResult) {
    handleQueryChange('');
    router.push(`/skin/${skin.id}`);
  }

  return (
    <div ref={containerRef} className={`relative z-40 w-full ${showExamples ? 'max-w-2xl' : 'max-w-6xl'}`}
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setIsOpen(false);
      }}
    >
      <div className={`flex items-center gap-related rounded-2xl border border-violet-200/30 bg-zinc-950/85 pr-related pl-control shadow-xl backdrop-blur-xl transition focus-within:border-violet-300 focus-within:ring-4 focus-within:ring-violet-400/15 ${showExamples ? 'h-16 sm:h-18' : 'h-14'}`}>
        <Search aria-hidden className="size-5 shrink-0 text-violet-300" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => handleQueryChange(e.target.value)}
          onFocus={() => query.trim().length >= 2 && setIsOpen(true)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setIsOpen(false);
            if (e.key === 'Enter' && isOpen && !isLoading && results[0]) {
              e.preventDefault();
              handleSelect(results[0]);
            }
          }}
          aria-label="Search skins"
          placeholder="Search for a skin…"
          className="h-full min-w-0 flex-1 text-base text-white outline-none placeholder:text-zinc-400 sm:text-lg"
        />
        {isLoading ? (
          <span role="status" className="grid size-11 place-items-center text-violet-300">
            <LoaderCircle aria-hidden className="size-5 motion-safe:animate-spin" />
            <span className="sr-only">Searching…</span>
          </span>
        ) : query ? (
          <button aria-label="Clear search" className="grid size-11 place-items-center rounded-xl text-zinc-300 hover:bg-white/10"
            onClick={() => { inputRef.current?.focus(); handleQueryChange(''); }}>
            <X className="size-5" />
          </button>
        ) : (
          <kbd className="mr-related hidden size-7 place-items-center rounded-md border border-white/15 bg-white/5 text-sm text-zinc-300 sm:grid">/</kbd>
        )}
      </div>

      {isOpen && !isLoading && results.length === 0 && (
        <div role="status" className="absolute w-full mt-related rounded-lg border border-zinc-700 bg-zinc-800 px-card py-item text-sm text-zinc-300 shadow-xl">
          {error ?? 'No skins found. Try a different name.'}
          {error && (
            <button type="button" onClick={retrySearch} className="ml-related text-violet-300 hover:text-violet-200 underline">
              Retry
            </button>
          )}
        </div>
      )}

      {isOpen && results.length > 0 && (
        <div className="absolute z-10 mt-related w-full overflow-hidden rounded-2xl border border-zinc-700 bg-zinc-950 p-menu shadow-xl">
          <ul className="max-h-[min(24rem,36dvh)] overflow-y-auto overscroll-contain">
            {results.map((skin) => (
              <li key={skin.id}>
                <button
                  onClick={() => handleSelect(skin)}
                  className="flex w-full items-center gap-related rounded-xl px-item py-item-y text-left transition-colors hover:bg-violet-300/10 focus-visible:bg-violet-300/10 focus-visible:-outline-offset-2"
                >
                  {skin.image_url && (
                    <img
                      src={skin.image_url}
                      alt=""
                      className="w-12 h-9 object-contain flex-shrink-0"
                    />
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="text-sm text-white">{skin.name}</div>
                    <div
                      className="mt-bound text-xs"
                      style={{ color: `color-mix(in srgb, ${RARITY_COLORS[skin.rarity_id] ?? '#888'}, white 30%)` }}
                    >
                      {skin.rarity_name}
                    </div>
                  </div>
                  <ArrowUpRight aria-hidden className="size-4 text-zinc-400" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {showExamples && (
        <div aria-label="Example searches" role="group" className={`mt-related flex items-center justify-center text-sm ${isOpen ? 'invisible' : ''}`}>
          {['Redline', 'Doppler', 'Fade'].map((example) => (
            <button key={example} className="min-h-11 rounded-lg px-control text-zinc-200 underline decoration-violet-200/40 underline-offset-4 transition-colors hover:text-white hover:decoration-white"
              onClick={() => { inputRef.current?.focus(); handleQueryChange(example); }}>
              {example}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
