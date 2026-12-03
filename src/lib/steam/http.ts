// The one place that talks HTTP to Steam: shared headers, adaptive request
// pacing, timeouts, optional static-IP relay support, and typed errors.
//
// We use `node:https` / `node:http` directly instead of Node's built-in
// `fetch()` (undici) because undici unconditionally injects `Accept-Language: *`
// and `Accept-Encoding: br, gzip, deflate`, which currently causes Steam's edge
// to answer anonymous `/market/listings` and `/market/actions` requests with an
// immediate HTTP 429 even when the IP is not rate-limited.
//
// Callers rely on the error type to decide what to do, so nothing here ever
// turns a failure into an empty result.

import http from 'node:http';
import https from 'node:https';
import zlib from 'node:zlib';

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

// Steam's anonymous per-IP limit is roughly ~20 requests per 5 minutes.
// Spacing requests ~15s apart stays below that ceiling continuously, instead of
// bursting at 3.5s and getting locked out for hours.
export const DEFAULT_MIN_INTERVAL_MS = 15_000;
export const MAX_STEAM_INTERVAL_MS = 60_000;
const MIN_ALLOWED_INTERVAL_MS = 3_000;
const JITTER_MS = 1_500;
const MAX_REDIRECTS = 5;

export class SteamError extends Error {
  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

// HTTP 429: stop sending requests for now.
export class SteamRateLimitError extends SteamError {
  constructor(
    message: string,
    readonly retryAfterMs: number | null = null,
  ) {
    super(message);
  }
}

// Any other non-success HTTP status, or a network failure / timeout.
export class SteamHttpError extends SteamError {
  constructor(
    message: string,
    readonly status: number | null,
  ) {
    super(message);
  }

  get retryable(): boolean {
    return this.status == null || this.status >= 500;
  }
}

// The response arrived but is not shaped the way this code expects. Usually
// means Steam changed something and a parser needs updating.
export class SteamFormatError extends SteamError {}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function getMinSteamIntervalMs(): number {
  const parsed = Number.parseInt(process.env.STEAM_MIN_INTERVAL_MS ?? '', 10);
  if (Number.isFinite(parsed) && parsed >= MIN_ALLOWED_INTERVAL_MS) {
    return Math.min(parsed, MAX_STEAM_INTERVAL_MS);
  }
  return DEFAULT_MIN_INTERVAL_MS;
}

let activeIntervalMs: number | null = null;

export function getSteamIntervalMs(): number {
  return activeIntervalMs ?? getMinSteamIntervalMs();
}

export function setSteamIntervalMs(ms: number): number {
  const min = getMinSteamIntervalMs();
  const clamped = Math.max(min, Math.min(MAX_STEAM_INTERVAL_MS, Math.round(ms)));
  activeIntervalMs = clamped;
  return clamped;
}

// Requests from this process are queued so that consecutive ones start at
// least `getSteamIntervalMs()` apart, even when callers run concurrently.
let nextSlot = 0;

async function waitForSlot(): Promise<void> {
  const now = Date.now();
  const slot = Math.max(now, nextSlot);
  nextSlot = slot + getSteamIntervalMs() + Math.random() * JITTER_MS;
  if (slot > now) await sleep(slot - now);
}

// Parse an HTTP Retry-After header (seconds or HTTP-date) into milliseconds.
export function parseRetryAfterMs(header: string | null, now = Date.now()): number | null {
  if (!header) return null;
  const trimmed = header.trim();
  if (!trimmed) return null;
  if (/^\d+$/.test(trimmed)) {
    const seconds = Number.parseInt(trimmed, 10);
    return seconds > 0 ? seconds * 1000 : null;
  }
  const timestamp = Date.parse(trimmed);
  if (!Number.isFinite(timestamp)) return null;
  const delta = timestamp - now;
  return delta > 0 ? delta : null;
}

// Steam accepts a market name in a URL path only with RFC 3986 encoding;
// encodeURIComponent leaves ! ' ( ) * as they are.
export function encodeMarketName(name: string): string {
  return encodeURIComponent(name).replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
}

const STEAM_ORIGIN = 'https://steamcommunity.com';

// Optional static-IP relay (e.g. a tiny reverse proxy on a dedicated VPS/Fly.io
// machine) so Vercel serverless functions do not share Steam's per-IP quota with
// other Vercel tenants. When unset, requests go straight to steamcommunity.com.
export function resolveSteamRequestUrl(url: string, relayBase = process.env.STEAM_RELAY_URL): string {
  const trimmed = relayBase?.trim();
  if (!trimmed || !url.startsWith(STEAM_ORIGIN)) return url;
  const base = trimmed.replace(/\/+$/, '');
  return `${base}${url.slice(STEAM_ORIGIN.length)}`;
}

export interface SteamRequest {
  accept: 'json' | 'html';
  timeoutMs?: number;
  headers?: Record<string, string>;
}

interface RawResponse {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: string;
  url: string;
}

function getRawOnce(
  url: string,
  headers: Record<string, string>,
  timeoutMs: number,
): Promise<RawResponse> {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const transport = parsed.protocol === 'http:' ? http : https;
    const req = transport.get(
      parsed,
      { headers },
      (res) => {
        const status = res.statusCode ?? 0;
        const encoding = (res.headers['content-encoding'] ?? '').toLowerCase();
        // Skip reading bodies for redirects; the caller follows Location.
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          resolve({ status, headers: res.headers, body: '', url });
          return;
        }

        let stream: NodeJS.ReadableStream = res;
        if (encoding === 'gzip') stream = res.pipe(zlib.createGunzip());
        else if (encoding === 'br') stream = res.pipe(zlib.createBrotliDecompress());
        else if (encoding === 'deflate') stream = res.pipe(zlib.createInflate());

        const chunks: Buffer[] = [];
        stream.on('data', (chunk: Buffer | string) => {
          chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
        });
        stream.on('end', () => {
          resolve({ status, headers: res.headers, body: Buffer.concat(chunks).toString('utf8'), url });
        });
        stream.on('error', (error) => {
          reject(new SteamHttpError(`Reading Steam's response failed: ${error.message}`, null));
        });
      },
    );

    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error(`Request to Steam timed out after ${timeoutMs}ms`));
    });
    req.on('error', (error) => {
      reject(new SteamHttpError(`Request to Steam failed: ${error.message}`, null));
    });
  });
}

async function getFollowingRedirects(
  initialUrl: string,
  headers: Record<string, string>,
  timeoutMs: number,
): Promise<RawResponse> {
  const deadline = Date.now() + timeoutMs;
  const initialHost = new URL(initialUrl).host;
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const remainingMs = deadline - Date.now();
    if (remainingMs <= 0) {
      throw new SteamHttpError(`Request to Steam timed out after ${timeoutMs}ms`, null);
    }
    const hopHeaders = new URL(currentUrl).host === initialHost ? headers : omitHeader(headers, 'x-relay-secret');
    const response = await getRawOnce(currentUrl, hopHeaders, remainingMs);
    const location = response.headers.location;
    if (response.status >= 300 && response.status < 400 && location) {
      const nextUrl = new URL(location, currentUrl).toString();
      currentUrl = resolveSteamRequestUrl(nextUrl);
      continue;
    }
    return response;
  }

  throw new SteamHttpError(`Too many redirects (${MAX_REDIRECTS}) from Steam`, null);
}

function omitHeader(headers: Record<string, string>, key: string): Record<string, string> {
  const copy = { ...headers };
  delete copy[key];
  return copy;
}

export async function steamText(
  url: string,
  { accept, timeoutMs = 30_000, headers }: SteamRequest,
): Promise<{ text: string; url: string }> {
  await waitForSlot();

  const targetUrl = resolveSteamRequestUrl(url);
  // Deliberately omit Accept-Language and Accept-Encoding (see file header).
  const requestHeaders: Record<string, string> = {
    'User-Agent': USER_AGENT,
    Accept:
      accept === 'json'
        ? 'application/json, text/plain, */*'
        : 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    ...headers,
  };
  if (targetUrl !== url && process.env.STEAM_RELAY_SECRET) {
    requestHeaders['x-relay-secret'] = process.env.STEAM_RELAY_SECRET;
  }

  const response = await getFollowingRedirects(targetUrl, requestHeaders, timeoutMs);

  if (response.status === 429) {
    const retryAfter = response.headers['retry-after'];
    const retryAfterHeader = Array.isArray(retryAfter) ? retryAfter[0] ?? null : retryAfter ?? null;
    throw new SteamRateLimitError('Steam returned HTTP 429 (rate limited)', parseRetryAfterMs(retryAfterHeader));
  }
  if (response.status < 200 || response.status >= 300) {
    throw new SteamHttpError(`Steam returned HTTP ${response.status}`, response.status);
  }
  return { text: response.body, url: response.url };
}
