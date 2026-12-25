'use client';

import { useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { RefreshCw } from '@keyline-icons/react/sharp/icons/refresh-cw';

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

  const message = {
    idle: hasPrices ? 'These prices may be out of date.' : null,
    loading: null,
    updated: 'Prices updated.',
    no_listings: hasPrices ? 'Steam has no active listings right now.' : 'Checked just now. Nothing is listed.',
    rate_limited: 'Steam is limiting requests, so these are saved prices. Try again in a few minutes.',
    failed: 'Steam didn’t answer. These are saved prices.',
  }[status];
  const canRefresh = status !== 'updated' && status !== 'no_listings';

  return (
    <div className="flex flex-wrap items-center gap-x-sibling text-sm text-zinc-300">
      <span role="status">{message}</span>
      {canRefresh && (
        <button
          type="button"
          onClick={handleRefresh}
          disabled={status === 'loading'}
          className="text-action inline-flex min-h-11 items-center gap-related font-medium"
        >
          <RefreshCw className={`size-4 ${status === 'loading' ? 'motion-safe:animate-spin' : ''}`} />
          {status === 'loading' ? 'Refreshing prices…' : 'Refresh prices'}
        </button>
      )}
    </div>
  );
}
