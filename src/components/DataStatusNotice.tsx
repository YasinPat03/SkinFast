import type { DataStatus } from '@/lib/market/status';

// Says so on the page when figures rest on old or incomplete market data.
// Renders nothing when the data is in good shape.
export default function DataStatusNotice({ status }: { status: DataStatus | null }) {
  if (!status) {
    return (
      <div className="rounded border border-amber-500/40 bg-amber-500/10 px-item py-item-y text-sm text-amber-400">
        Couldn’t verify prices. They may be out of date.
      </div>
    );
  }
  if (!status.listings_stale && !status.sales_incomplete) return null;

  const coverage = Math.round(status.sales_coverage * 100);
  const stale = status.listings.listed_older_than_24h;

  return (
    <div className="space-y-bound rounded border border-amber-500/40 bg-amber-500/10 px-item py-item-y text-sm text-amber-400">
      {status.listings_stale && (
        <p>
          {stale.toLocaleString('en-US')} listing {stale === 1 ? 'price is' : 'prices are'} over 24 hours old. Input costs may have changed.
        </p>
      )}
      {status.sales_incomplete && (
        <p>
          Sales data covers {coverage}% of listed items. Some return estimates are incomplete.
        </p>
      )}
    </div>
  );
}
