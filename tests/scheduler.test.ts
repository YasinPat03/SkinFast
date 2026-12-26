import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cooldownMs, decideSlice, nextIntervalMs, syncAfterDiscovery } from '../src/lib/market/scheduler';

const HOUR = 3_600_000;
const now = Date.parse('2026-12-03T12:00:00Z');
const base = {
  now,
  cooldownUntil: null,
  discoveryStartedAt: null,
  lastDiscoveryCompletedAt: null,
  hasGroupCache: true,
  discoveryIntervalHours: 12,
};
const hoursAgo = (hours: number) => new Date(now - hours * HOUR).toISOString();

test('an active cooldown sends nothing, whatever is due', () => {
  assert.equal(decideSlice({ ...base, cooldownUntil: now + 60_000, discoveryStartedAt: hoursAgo(1) }), 'cooldown');
});

test('an expired cooldown no longer blocks', () => {
  assert.equal(decideSlice({ ...base, cooldownUntil: now - 1, lastDiscoveryCompletedAt: hoursAgo(1) }), 'sync');
});

test('an empty group cache or in-progress discovery runs discovery first', () => {
  assert.equal(decideSlice({ ...base, hasGroupCache: false, lastDiscoveryCompletedAt: hoursAgo(1) }), 'discovery');
  assert.equal(decideSlice({ ...base, discoveryStartedAt: hoursAgo(0.2), lastDiscoveryCompletedAt: hoursAgo(2) }), 'discovery');
});

test('with no completed discovery on record, discovery runs', () => {
  assert.equal(decideSlice(base), 'discovery');
  assert.equal(decideSlice({ ...base, lastDiscoveryCompletedAt: 'not a date' }), 'discovery');
});

test('between discovery passes, unified skin sync gets the slice', () => {
  assert.equal(decideSlice({ ...base, lastDiscoveryCompletedAt: hoursAgo(11.9) }), 'sync');
});

test('a new discovery pass starts once the interval has passed', () => {
  assert.equal(decideSlice({ ...base, lastDiscoveryCompletedAt: hoursAgo(12) }), 'discovery');
  assert.equal(decideSlice({ ...base, lastDiscoveryCompletedAt: hoursAgo(30) }), 'discovery');
});

test('the 429 back-off doubles from 5 minutes and caps at 60 minutes, honouring Retry-After', () => {
  const minutes = [0, 1, 2, 3, 4, 5, 10].map((strikes) => cooldownMs(strikes) / 60_000);
  assert.deepEqual(minutes, [5, 5, 10, 20, 40, 60, 60]);
  // Retry-After longer than the base curve is respected (capped at 60 min).
  assert.equal(cooldownMs(1, 12 * 60_000), 12 * 60_000);
  assert.equal(cooldownMs(1, 2 * 60_000), 5 * 60_000);
  assert.equal(cooldownMs(1, 180 * 60_000), 60 * 60_000);
});

test('AIMD pacing widens on 429 and decays smoothly after sustained clean slices', () => {
  assert.equal(
    nextIntervalMs({ currentMs: 15_000, minMs: 15_000, maxMs: 60_000, rateLimited: true, cleanRequests: 0 }),
    22_500,
  );
  assert.equal(
    nextIntervalMs({ currentMs: 50_000, minMs: 15_000, maxMs: 60_000, rateLimited: true, cleanRequests: 0 }),
    60_000,
  );
  // Few clean requests hold steady.
  assert.equal(
    nextIntervalMs({ currentMs: 22_500, minMs: 15_000, maxMs: 60_000, rateLimited: false, cleanRequests: 3 }),
    22_500,
  );
  // Sustained clean requests step down by 1s until minMs.
  assert.equal(
    nextIntervalMs({ currentMs: 22_500, minMs: 15_000, maxMs: 60_000, rateLimited: false, cleanRequests: 10 }),
    21_500,
  );
  assert.equal(
    nextIntervalMs({ currentMs: 15_000, minMs: 15_000, maxMs: 60_000, rateLimited: false, cleanRequests: 10 }),
    15_000,
  );
});

test('pacing recovers from the widest spacing, where only four requests fit in a slice', () => {
  const clean = { minMs: 15_000, maxMs: 60_000, rateLimited: false };
  assert.equal(nextIntervalMs({ ...clean, currentMs: 60_000, cleanRequests: 4 }), 59_000);
  assert.equal(nextIntervalMs({ ...clean, currentMs: 60_000, cleanRequests: 2 }), 60_000);

  // Requests that fit when they may start during the first 185 s (the CLI worker).
  let interval = 60_000;
  for (let slice = 0; slice < 45; slice++) {
    interval = nextIntervalMs({ ...clean, currentMs: interval, cleanRequests: Math.floor(185_000 / (interval + 1_500)) + 1 });
  }
  assert.equal(interval, 15_000);
});

test('a discovery pass that fails does not hold up prices, a rate limit does', () => {
  assert.equal(syncAfterDiscovery({ status: 'ok', completed: true, rateLimited: false }), true);
  assert.equal(syncAfterDiscovery({ status: 'failed', completed: false, rateLimited: false }), true);
  assert.equal(syncAfterDiscovery({ status: 'failed', completed: false, rateLimited: true }), false);
  // Out of time, more pages to go.
  assert.equal(syncAfterDiscovery({ status: 'ok', completed: false, rateLimited: false }), false);
  assert.equal(syncAfterDiscovery({ status: 'crashed', completed: false, rateLimited: false }), false);
});
