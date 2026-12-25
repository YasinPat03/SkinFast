import Notice from '@/components/Notice';
import { pluralize } from '@/lib/format';
import type { DataStatus } from '@/lib/market/status';

// Says so on the page when figures rest on old or incomplete market data.
// Renders nothing when the data is in good shape.
export default function DataStatusNotice({ status }: { status: DataStatus | null }) {
  if (!status) {
    return <Notice><p>We couldn’t check how fresh these prices are. They may be out of date.</p></Notice>;
  }
  if (!status.listings_stale && !status.sales_incomplete) return null;

  const stale = status.listings.listed_older_than_24h;
  return (
    <Notice>
      {status.listings_stale && (
        <p>
          {pluralize(stale, 'listing')} of {status.listings.listed_variants.toLocaleString('en-US')} {stale === 1 ? 'was' : 'were'} last checked over 24 hours ago, so some input costs may have changed.
        </p>
      )}
      {status.sales_incomplete && (
        <p>
          Sales data covers {Math.round(status.sales_coverage * 100)}% of listed items, so some returns are incomplete.
        </p>
      )}
    </Notice>
  );
}
