// Shared rate-limit state across every server invocation and CLI worker that
// talks to Steam:
//   steam:cooldown_until  ISO time the back-off ends ('' when none)
//   steam:strikes         429s in a row without a clean slice in between
//   steam:interval_ms     adaptive spacing between consecutive Steam requests
//
// After a 429, nobody sends another request until the cooldown ends, AND the
// adaptive interval widens so the deployment settles below Steam's ceiling
// instead of repeatedly slamming into 429s.

import { MAX_STEAM_INTERVAL_MS, getMinSteamIntervalMs, setSteamIntervalMs } from '../steam/http';
import { cooldownMs, nextIntervalMs } from './scheduler';
import { getState, getStates, setStates } from './state';

const KEY = {
  until: 'steam:cooldown_until',
  strikes: 'steam:strikes',
  intervalMs: 'steam:interval_ms',
} as const;

export const STEAM_GUARD_KEYS = KEY;
export const STEAM_LOCK_KEY = 'lock:steam';
export const STEAM_LOCK_TTL_MS = 6 * 60 * 1000;

export interface SteamCooldown {
  until: Date | null;
  strikes: number;
  intervalMs: number;
}

export async function getSteamCooldown(): Promise<SteamCooldown> {
  const state = await getStates(Object.values(KEY));
  const until = state[KEY.until] ? new Date(state[KEY.until]) : null;
  const minMs = getMinSteamIntervalMs();
  const parsedInterval = Number.parseInt(state[KEY.intervalMs] ?? '', 10);
  const intervalMs = Number.isFinite(parsedInterval) && parsedInterval >= minMs
    ? Math.min(parsedInterval, MAX_STEAM_INTERVAL_MS)
    : minMs;

  return {
    until: until && Number.isFinite(until.getTime()) ? until : null,
    strikes: Number.parseInt(state[KEY.strikes] ?? '0', 10) || 0,
    intervalMs,
  };
}

// Load the persisted adaptive pacing interval into this process's HTTP pacer.
export async function applyAdaptiveSteamInterval(): Promise<number> {
  const { intervalMs } = await getSteamCooldown();
  return setSteamIntervalMs(intervalMs);
}

// Whether a request may be sent now (returns cooldown end when cooling down).
export async function steamCoolingDown(): Promise<Date | null> {
  const { until } = await getSteamCooldown();
  return until && until.getTime() > Date.now() ? until : null;
}

// Whether the background scraper currently holds `lock:steam`. Used by
// on-demand refreshes so visitor clicks never overlap with the active scan.
export async function isSteamBusy(): Promise<boolean> {
  const value = await getState(STEAM_LOCK_KEY);
  if (!value) return false;
  const takenAt = Date.parse(value);
  return Number.isFinite(takenAt) && Date.now() - takenAt < STEAM_LOCK_TTL_MS;
}

export async function noteRateLimited(retryAfterMs: number | null = null): Promise<{ until: Date; intervalMs: number }> {
  const { strikes, intervalMs } = await getSteamCooldown();
  const nextStrikes = strikes + 1;
  const until = new Date(Date.now() + cooldownMs(nextStrikes, retryAfterMs));
  const nextInterval = nextIntervalMs({
    currentMs: intervalMs,
    minMs: getMinSteamIntervalMs(),
    maxMs: MAX_STEAM_INTERVAL_MS,
    rateLimited: true,
    cleanRequests: 0,
  });
  setSteamIntervalMs(nextInterval);
  await setStates({
    [KEY.until]: until.toISOString(),
    [KEY.strikes]: String(nextStrikes),
    [KEY.intervalMs]: String(nextInterval),
  });
  return { until, intervalMs: nextInterval };
}

// A slice that reached Steam without a 429: reset the strike counter and, once
// enough clean requests land, gently step the spacing back toward the minimum.
export async function noteSteamOk(cleanRequests = 0): Promise<number> {
  const { strikes, until, intervalMs } = await getSteamCooldown();
  const nextInterval = nextIntervalMs({
    currentMs: intervalMs,
    minMs: getMinSteamIntervalMs(),
    maxMs: MAX_STEAM_INTERVAL_MS,
    rateLimited: false,
    cleanRequests,
  });
  setSteamIntervalMs(nextInterval);

  if (strikes === 0 && !until && nextInterval === intervalMs) return nextInterval;
  await setStates({
    [KEY.until]: '',
    [KEY.strikes]: '0',
    [KEY.intervalMs]: String(nextInterval),
  });
  return nextInterval;
}
