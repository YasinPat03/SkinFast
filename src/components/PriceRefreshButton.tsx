'use client';

import { useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';

type Status = 'idle' | 'loading' | 'updated' | 'no_listings' | 'rate_limited' | 'failed';

interface RefreshResponse {
  status?: string;
  updated?: unknown;
  missing?: unknown;
  last_sold_updated?: unknown;
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}

// Manual-only refresh button: auto-firing on every skin page mount caused
// visitor traffic and crawlers to burn Vercel's shared Steam per-IP quota and
// trigger global cooldowns for the background scraper.
export default function PriceRefreshButton({
  skinId,
  isStale,
  hasPrices,
}: {
  skinId: string;
  isStale: boolean;
  hasPrices: boolean;
}) {
  const [status, setStatus] = useState<Status>('idle');
  const router = useRouter();

  const handleRefresh = useCallback(async () => {
    setStatus('loading');
    try {
      const res = await fetch('/api/refresh-price', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ skin_id: skinId }),
      });

      let json: RefreshResponse | null = null;
      try {
        json = (await res.json()) as RefreshResponse;
      } catch {
        json = null;
      }
      const updated = asStringArray(json?.updated);
      const missing = asStringArray(json?.missing);
      const lastSoldUpdated = asStringArray(json?.last_sold_updated);

      // Any rows written -> re-render the server component so the price table
      // and the "Prices updated: ..." label reflect the DB, whatever the status.
      if (updated.length > 0 || missing.length > 0 || lastSoldUpdated.length > 0) router.refresh();

      // "Prices updated" is only ever shown when at least one price was written.
      if (res.ok && json?.status === 'ok' && updated.length > 0) {
        setStatus('updated');
      } else if (json?.status === 'rate_limited') {
        setStatus('rate_limited');
      } else if (res.ok && (json?.status === 'no_results' || json?.status === 'ok')) {
        setStatus('no_listings');
      } else {
        setStatus('failed');
      }
    } catch {
      setStatus('failed');
    }
  }, [skinId, router]);

  // Once a refresh has run, keep its outcome visible even after the re-rendered
  // page no longer considers the prices stale.
  if (!isStale && status === 'idle') return null;

  const tryAgain = (
    <button
      type="button"
      onClick={handleRefresh}
      className="min-h-11 shrink-0 font-medium text-violet-300 underline underline-offset-4 hover:text-violet-100"
    >
      Try again
    </button>
  );

  return (
    <div role="status" className="flex min-h-11 flex-wrap items-center justify-center gap-x-related text-sm sm:justify-start">
      {status === 'idle' && (
        <>
          {hasPrices && <span className="text-yellow-500">Prices may be stale</span>}
          <button
            type="button"
            onClick={handleRefresh}
            className="min-h-11 shrink-0 font-medium text-violet-300 underline underline-offset-4 hover:text-violet-100"
          >
            Refresh
          </button>
        </>
      )}
      {status === 'loading' && <span className="text-yellow-500">Updating prices...</span>}
      {status === 'updated' && <span className="text-green-400">Prices updated</span>}
      {status === 'no_listings' && (
        <span className="text-zinc-400">{hasPrices ? 'No active Steam listings' : 'Checked just now'}</span>
      )}
      {status === 'rate_limited' && (
        <>
          <span className="text-yellow-500">
            Steam is busy or rate-limiting refreshes. Showing cached prices.
          </span>
          {tryAgain}
        </>
      )}
      {status === 'failed' && (
        <>
          <span className="text-red-400">Couldn&apos;t refresh prices.</span>
          {tryAgain}
        </>
      )}
    </div>
  );
}
