import { Skeleton } from '@/components/ui/skeleton';

// Same boxes as the page, so nothing jumps when the figures arrive.
export default function Loading() {
  return (
    <div role="status" className="flex flex-1 flex-col items-center gap-section p-page">
      <span className="sr-only">Loading skin…</span>
      <div className="panel grid w-full max-w-6xl lg:grid-cols-2">
        <div className="space-y-group p-panel">
          <div className="mx-auto aspect-4/3 w-full max-w-64 sm:max-w-sm" />
          <Skeleton className="h-6 w-24" />
          <Skeleton className="h-8 w-64 max-w-full sm:h-12" />
          <Skeleton className="h-6 w-28" />
          <Skeleton className="h-8 w-full max-w-md" />
        </div>
        <div className="space-y-group border-white/10 p-panel max-lg:border-t lg:border-l">
          <Skeleton className="h-7 w-28" />
          {Array.from({ length: 5 }, (_, index) => (
            <div key={index} className="flex h-16 items-center justify-between gap-group">
              <Skeleton className="h-5 w-28" />
              <Skeleton className="h-5 w-20" />
              <Skeleton className="h-5 w-20" />
            </div>
          ))}
        </div>
      </div>
      <div className="panel w-full max-w-6xl space-y-group p-panel">
        <Skeleton className="h-7 w-44" />
        <Skeleton className="h-11 w-full max-w-xl" />
        <Skeleton className="h-104 w-full" />
      </div>
      <div className="panel w-full max-w-6xl space-y-group p-panel">
        <Skeleton className="h-7 w-72 max-w-full" />
        <Skeleton className="h-11 w-full max-w-xl" />
      </div>
    </div>
  );
}
