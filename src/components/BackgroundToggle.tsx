'use client';

import { Pause } from '@keyline-icons/react/sharp/icons/pause';
import { Play } from '@keyline-icons/react/sharp/icons/play';
import { setBackgroundPaused, useBackgroundPaused, useReducedMotion } from '@/lib/background-motion';

export default function BackgroundToggle() {
  const paused = useBackgroundPaused();
  // The background already stands still for people who asked their system for less motion.
  if (useReducedMotion()) return null;

  const Icon = paused ? Play : Pause;
  return (
    <button
      type="button"
      onClick={() => setBackgroundPaused(!paused)}
      className="flex min-h-11 items-center gap-related hover:text-white"
    >
      <Icon className="size-4" />
      {paused ? 'Play background' : 'Pause background'}
    </button>
  );
}
