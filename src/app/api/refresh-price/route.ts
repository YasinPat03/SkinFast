import { revalidatePath } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';
import { skinPath } from '@/lib/explore';
import { type SkinRefreshResult, refreshSkin } from '@/lib/market/skin-refresh';
import {
  applyAdaptiveSteamInterval,
  isSteamBusy,
  noteRateLimited,
  steamCoolingDown,
} from '@/lib/market/steam-guard';
import { getCatalog } from '@/lib/tradeup/catalog-db';

// One listing-group download (plus optional single search fallback).
export const maxDuration = 90;

// Best-effort guard per server instance:
//  - concurrent callers for the same skin share one in-flight refresh,
//  - the same skin is not re-fetched within 60s, and
//  - distinct skins are spaced at least GLOBAL_SPACING_MS apart so traffic
//    cannot burst Steam's per-IP quota.
const PER_SKIN_COOLDOWN_MS = 60_000;
const GLOBAL_SPACING_MS = 15_000;
const MAX_TRACKED = 500;
const recent = new Map<string, { at: number; result: Promise<SkinRefreshResult> }>();
let lastGlobalRefreshAt = 0;

function prune(now: number): void {
  if (recent.size < MAX_TRACKED) return;
  for (const [id, entry] of recent) {
    if (now - entry.at >= PER_SKIN_COOLDOWN_MS) recent.delete(id);
  }
}

function rateLimitedResult(note: string): SkinRefreshResult {
  return {
    status: 'rate_limited',
    query: '',
    requested: [],
    updated: [],
    missing: [],
    last_sold_updated: [],
    complete: false,
    notes: [note],
    rate_limited: true,
  };
}

export async function POST(request: NextRequest) {
  let body: unknown = null;
  try {
    body = await request.json();
  } catch {
    body = null;
  }
  const skinId = body && typeof body === 'object' ? (body as { skin_id?: unknown }).skin_id : undefined;
  if (typeof skinId !== 'string' || skinId.trim() === '') {
    return NextResponse.json({ error: 'skin_id (string) required' }, { status: 400 });
  }

  // Never compete with an active cooldown or an in-progress background scan.
  const [coolingUntil, busy] = await Promise.all([steamCoolingDown(), isSteamBusy()]);
  if (coolingUntil) {
    return NextResponse.json(
      rateLimitedResult(`Steam is rate-limiting this server; refreshes resume after ${coolingUntil.toISOString()}.`),
    );
  }
  if (busy) {
    return NextResponse.json(
      rateLimitedResult('A background Steam sync is already running; showing cached prices to avoid rate limits.'),
    );
  }

  const now = Date.now();
  let entry = recent.get(skinId);
  if (!entry || now - entry.at >= PER_SKIN_COOLDOWN_MS) {
    if (now - lastGlobalRefreshAt < GLOBAL_SPACING_MS) {
      return NextResponse.json(
        rateLimitedResult('Another skin was refreshed a few seconds ago; wait a moment before trying again.'),
      );
    }
    lastGlobalRefreshAt = now;
    prune(now);
    await applyAdaptiveSteamInterval();
    entry = {
      at: now,
      result: refreshSkin(skinId).then(async (refreshed) => {
        if (refreshed.rate_limited) await noteRateLimited(refreshed.retry_after_ms ?? null);
        return refreshed;
      }),
    };
    recent.set(skinId, entry);
  }

  let result: SkinRefreshResult;
  try {
    result = await entry.result;
  } catch (error) {
    // Only a database failure gets here; do not hand it to the next caller.
    recent.delete(skinId);
    console.warn(`[refresh-price] ${skinId} failed: ${error}`);
    return NextResponse.json({ error: 'Refresh failed' }, { status: 500 });
  }

  if (result.status === 'not_found') return NextResponse.json({ error: 'Skin not found' }, { status: 404 });
  if (result.updated.length > 0 || result.missing.length > 0 || result.last_sold_updated.length > 0) {
    try {
      // Phases share prices, so each phase's page is out of date too.
      const catalog = await getCatalog();
      const item = catalog.itemBySkinId.get(skinId);
      if (item) for (const path of [skinPath(catalog, item), ...item.skinIds.map((id) => `/skin/${id}`)]) revalidatePath(path);
    } catch {
      // Outside Next.js, or the catalog can't be read: the pages renew themselves.
    }
  }
  return NextResponse.json(result);
}
