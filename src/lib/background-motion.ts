'use client';

// Whether the page background moves. Shared by the background and the footer
// button that pauses it, and remembered on this device.

import { useSyncExternalStore } from 'react';

const STORAGE_KEY = 'skinfast:background-paused';
const listeners = new Set<() => void>();
let paused: boolean | null = null;

function isPaused(): boolean {
  if (paused === null) {
    try {
      paused = localStorage.getItem(STORAGE_KEY) === '1';
    } catch {
      paused = false;
    }
  }
  return paused;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setBackgroundPaused(next: boolean) {
  paused = next;
  try {
    localStorage.setItem(STORAGE_KEY, next ? '1' : '0');
  } catch {
    // Storage can be blocked; the choice then lasts until the page is closed.
  }
  listeners.forEach((listener) => listener());
}

export function useBackgroundPaused(): boolean {
  return useSyncExternalStore(subscribe, isPaused, () => false);
}

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    (listener) => {
      const query = window.matchMedia(REDUCED_MOTION);
      query.addEventListener('change', listener);
      return () => query.removeEventListener('change', listener);
    },
    () => window.matchMedia(REDUCED_MOTION).matches,
    () => false,
  );
}
