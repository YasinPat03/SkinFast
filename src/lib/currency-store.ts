'use client';

// Which currency this browser shows, shared by every price on the page.

import { useSyncExternalStore } from 'react';
import { CURRENCY_KEY, type Currency, type CurrencyAnswer, RATES_FRESH_MS, RATES_USABLE_MS, type SavedCurrency, USD } from './currency';

declare global {
  interface Window {
    // The request the boot script started, before this file was loaded.
    __currency?: Promise<CurrencyAnswer>;
  }
}

interface State {
  currency: Currency;
  // Without rates only US dollars can be shown.
  hasFailed: boolean;
  rates: Record<string, number> | null;
}

const INITIAL: State = { currency: USD, hasFailed: false, rates: null };

let state = INITIAL;
let saved: SavedCurrency | null = null;
let chosen: string | null = null;
let hasStarted = false;
const listeners = new Set<() => void>();

const ageOf = (entry: SavedCurrency | null) => (entry ? Date.now() - entry.at : Infinity);

function read(): SavedCurrency | null {
  try {
    const entry = JSON.parse(localStorage.getItem(CURRENCY_KEY) ?? 'null');
    return entry && typeof entry.at === 'number' && entry.rates ? entry : null;
  } catch {
    return null;
  }
}

function write(entry: SavedCurrency) {
  try {
    localStorage.setItem(CURRENCY_KEY, JSON.stringify(entry));
  } catch {
    // Private windows can refuse. The choice then lasts until the page is closed.
  }
}

function show(hasFailed = false) {
  const usable = ageOf(saved) < RATES_USABLE_MS ? saved : null;
  const code = usable ? (chosen ?? usable.local) : USD.code;
  const rate = usable?.rates[code];
  const currency = code !== USD.code && rate ? { code, rate } : USD;
  const isSame = currency.code === state.currency.code && currency.rate === state.currency.rate;
  state = { currency: isSame ? state.currency : currency, hasFailed: hasFailed && !usable, rates: usable?.rates ?? null };
  // Stays on for other currencies: parts of the page that arrive later start in dollars too.
  document.documentElement.toggleAttribute('data-converting', currency !== USD);
  for (const listener of listeners) listener();
}

async function load() {
  try {
    const answer = await (window.__currency ?? fetch('/api/currency').then((res) => {
      if (!res.ok) throw new Error(String(res.status));
      return res.json() as Promise<CurrencyAnswer>;
    }));
    saved = { ...answer, chosen, at: Date.now() };
    write(saved);
    show();
  } catch {
    show(true);
  }
}

function start() {
  hasStarted = true;
  saved = read();
  chosen = saved?.chosen ?? null;
  if (ageOf(saved) < RATES_USABLE_MS) show();
  if (!(ageOf(saved) < RATES_FRESH_MS)) load();
  // Another tab changed it.
  window.addEventListener('storage', (event) => {
    if (event.key !== CURRENCY_KEY) return;
    saved = read() ?? saved;
    chosen = saved?.chosen ?? null;
    show();
  });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!hasStarted) start();
  return () => { listeners.delete(listener); };
}

export function chooseCurrency(code: string) {
  chosen = code;
  // Before the rates are here, load() picks the choice up.
  if (!saved) return;
  saved = { ...saved, chosen };
  write(saved);
  show();
}

export function useCurrency(): Currency {
  return useSyncExternalStore(subscribe, () => state.currency, () => USD);
}

export function useCurrencyState(): State {
  return useSyncExternalStore(subscribe, () => state, () => INITIAL);
}
