import type { ReactNode } from 'react';
import { TriangleAlert } from '@keyline-icons/react/sharp/icons/triangle-alert';

// Something that affects how far a figure can be trusted.
export default function Notice({ children, role }: { children: ReactNode; role?: 'alert' | 'status' }) {
  return (
    <div role={role} className="flex items-start gap-related text-sm leading-5 text-amber-200">
      <TriangleAlert className="size-5 shrink-0 text-amber-400" />
      <div className="max-w-4xl space-y-bound text-pretty">{children}</div>
    </div>
  );
}
