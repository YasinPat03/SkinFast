import { formatChance } from '@/lib/format';

export interface StripSegment {
  share: number;
  good: boolean;
}

// Every outcome of a contract at its true width. Solid is the result you want,
// dithered is the rest, so the split reads without relying on colour.
export default function OutcomeStrip({ segments, label }: { segments: StripSegment[]; label: string }) {
  const ordered = [...segments].sort((a, b) => Number(b.good) - Number(a.good) || b.share - a.share);
  const good = segments.reduce((sum, segment) => sum + (segment.good ? segment.share : 0), 0);

  return (
    <span role="img" aria-label={`${formatChance(good)} ${label}`} className="flex h-2 w-full overflow-hidden">
      {ordered.map((segment, index) => (
        <span
          key={index}
          className={`border-zinc-950 not-last:border-r ${segment.good ? 'bg-green-400' : 'dither-fill text-zinc-500'}`}
          style={{ flexGrow: segment.share, flexBasis: 0 }}
        />
      ))}
    </span>
  );
}
