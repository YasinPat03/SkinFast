'use client';

import { useEffect, useState } from 'react';

const characters = 'abcdefghijklmnopqrstuvwxyz!@#$%^&*()_+';

export function ScrambleText({ text, speed = 20 }: {
  text: string;
  speed?: number;
}) {
  const [frame, setFrame] = useState<string | null>(null);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    let index = 0;
    let timer = window.setTimeout(tick, 0);
    function tick() {
      if (index >= text.length) {
        setFrame(null);
        return;
      }
      const scrambled = text.slice(index, index + 2).replace(/\S/g, () =>
        characters[Math.floor(Math.random() * characters.length)]
      );
      setFrame(text.slice(0, index) + scrambled);
      index++;
      timer = window.setTimeout(tick, speed);
    }
    return () => window.clearTimeout(timer);
  }, [text, speed]);

  // Keep the real text in flow for sizing and assistive technology.
  return (
    <span className="relative inline-block max-w-full align-bottom">
      <span className={frame === null ? undefined : 'motion-safe:opacity-0'}>{text}</span>
      {frame !== null && (
        <span aria-hidden className="pointer-events-none absolute inset-0 overflow-clip whitespace-pre-wrap text-left motion-reduce:hidden">
          {frame}
        </span>
      )}
    </span>
  );
}
