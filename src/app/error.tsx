'use client';

import Link from 'next/link';

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex flex-col flex-1 items-center justify-center px-page py-region text-center">
      <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">Something went wrong</h1>
      <p className="mt-related text-zinc-400 text-sm max-w-md text-center">
        {error.message || 'An unexpected error occurred.'}
      </p>
      <div className="flex flex-wrap justify-center gap-sibling mt-section">
        <button
          onClick={reset}
          className="primary-action"
        >
          Try again
        </button>
        <Link
          href="/"
          className="secondary-action"
        >
          Back to Search
        </Link>
      </div>
    </div>
  );
}
