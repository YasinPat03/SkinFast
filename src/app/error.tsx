'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { CrtMonitor } from 'trazo-stickers';
import StateScreen from '@/components/StateScreen';

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <StateScreen
      sticker={<CrtMonitor size={112} />}
      title="This page didn’t load"
      actions={
        <>
          <button type="button" onClick={reset} className="primary-action">Load again</button>
          <Link href="/" className="secondary-action">Search skins</Link>
        </>
      }
    >
      Something failed on our side while fetching prices. Loading it again usually works.
      {error.digest && <span className="mt-related block text-sm text-zinc-400">Reference: {error.digest}</span>}
    </StateScreen>
  );
}
