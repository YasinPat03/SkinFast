'use client';

import { type ReactNode, useEffect, useRef, useState } from 'react';

// A row that opens. What's inside is drawn the first time it is opened, so a page
// with many rows doesn't send markup nobody looks at.
export default function OpenDetails({ summary, className, children }: {
  summary: ReactNode;
  className?: string;
  children: () => ReactNode;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  const [wasOpened, setWasOpened] = useState(false);

  useEffect(() => {
    const details = ref.current;
    if (!details) return;
    const onToggle = () => { if (details.open) setWasOpened(true); };
    // It may have been opened before this script ran.
    onToggle();
    details.addEventListener('toggle', onToggle);
    return () => details.removeEventListener('toggle', onToggle);
  }, []);

  return (
    <details ref={ref} className={className}>
      {summary}
      {wasOpened && children()}
    </details>
  );
}
