// Pure scheduling and rate-limit adaptation policies for the direct Steam
// scraper. Kept database-free so every branch is unit-tested.
//
// Why one unified pipeline:
//  - `/market/actions?q=Search` (count=100) discovers every active CS2 skin's
//    `market_bucket_group_id` in ~20 requests (once every 12h).
//  - `/market/listings/730/<groupId>` refreshes BOTH every wear's lowest active
//    listing AND every wear's last-5-sold average in a single direct GET.
//  - Running one serial stream at a sustainable per-IP interval eliminates the
//    competing-cron bursts that used to trigger multi-hour 429 bans.

export type SliceChoice = 'cooldown' | 'discovery' | 'sync';

export interface SliceInput {
  now: number;
  // When the current 429 back-off ends (ms since epoch), or null.
  cooldownUntil: number | null;
  // Non-empty while a 20-page group-discovery pass is mid-flight.
  discoveryStartedAt: string | null;
  // When the last full group-discovery pass finished.
  lastDiscoveryCompletedAt: string | null;
  // Whether the cached skin -> groupId map is empty (bootstrap needed).
  hasGroupCache: boolean;
  // How often to re-run the ~20-request group discovery pass.
  discoveryIntervalHours: number;
}

export function decideSlice(input: SliceInput): SliceChoice {
  if (input.cooldownUntil != null && input.cooldownUntil > input.now) return 'cooldown';
  if (input.discoveryStartedAt || !input.hasGroupCache) return 'discovery';
  if (!input.lastDiscoveryCompletedAt) return 'discovery';
  const completedAt = new Date(input.lastDiscoveryCompletedAt).getTime();
  if (!Number.isFinite(completedAt)) return 'discovery';
  return input.now - completedAt >= input.discoveryIntervalHours * 3_600_000 ? 'discovery' : 'sync';
}

export interface DiscoveryRun {
  status: 'ok' | 'failed' | 'crashed' | 'skipped';
  completed: boolean;
  rateLimited: boolean;
}

// Whether prices may be synced with what is left of a slice that ran discovery.
// A pass that failed is retried on the next slice, and prices must not wait for
// it: a search page Steam keeps answering badly would stop every update.
export function syncAfterDiscovery(run: DiscoveryRun): boolean {
  return !run.rateLimited && (run.completed || run.status === 'failed');
}

const BASE_COOLDOWN_MS = 5 * 60 * 1000;
const MAX_COOLDOWN_MS = 60 * 60 * 1000;

// Back-off after the `strikes`-th 429 in a row: 5, 10, 20, 40, then 60 minutes.
// If Steam sends an explicit `Retry-After` longer than our curve, honour it.
export function cooldownMs(strikes: number, retryAfterMs: number | null = null): number {
  const n = Math.max(1, Math.floor(strikes));
  const curved = Math.min(MAX_COOLDOWN_MS, BASE_COOLDOWN_MS * 2 ** (n - 1));
  if (retryAfterMs != null && Number.isFinite(retryAfterMs) && retryAfterMs > curved) {
    return Math.min(MAX_COOLDOWN_MS, Math.round(retryAfterMs));
  }
  return curved;
}

export interface AdaptiveIntervalInput {
  currentMs: number;
  minMs: number;
  maxMs: number;
  rateLimited: boolean;
  // Successful requests completed in this slice without a 429.
  cleanRequests: number;
}

const RATE_LIMIT_MULTIPLIER = 1.5;
const CLEAN_DECAY_MS = 1_000;
const MIN_CLEAN_REQUESTS_TO_SPEED_UP = 5;
// Time a slice reliably has for starting requests. At the widest spacing fewer
// than five fit, and asking for five would keep the spacing there for good.
const REQUEST_WINDOW_MS = 180_000;

// AIMD pacing: any 429 increases spacing by 50% (up to maxMs) so subsequent
// slices settle underneath Steam's per-IP threshold; sustained clean slices
// slowly step back down toward minMs.
export function nextIntervalMs(input: AdaptiveIntervalInput): number {
  const clamp = (ms: number) => Math.max(input.minMs, Math.min(input.maxMs, Math.round(ms)));
  const base = clamp(input.currentMs);
  if (input.rateLimited) {
    return clamp(base * RATE_LIMIT_MULTIPLIER);
  }
  const sustained = Math.min(MIN_CLEAN_REQUESTS_TO_SPEED_UP, Math.max(1, Math.floor(REQUEST_WINDOW_MS / base)));
  if (input.cleanRequests >= sustained) {
    return clamp(base - CLEAN_DECAY_MS);
  }
  return base;
}
