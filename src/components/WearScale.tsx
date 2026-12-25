import { shortWear } from '@/lib/skin-display';
import { WEARS } from '@/lib/tradeup/float';

// The game's float scale from 0 to 1, with the part this skin can have filled in.
export default function WearScale({ min, max }: { min: number; max: number }) {
  return (
    <div
      role="img"
      aria-label={`Float ${min.toFixed(2)} to ${max.toFixed(2)} on a scale from 0 to 1`}
      className="w-full max-w-md text-xs text-zinc-300 tabular-nums"
    >
      <div className="relative flex h-3 overflow-hidden">
        {WEARS.map((wear) => (
          <span key={wear.name} className="dither-fill text-zinc-700" style={{ width: `${(wear.max - wear.min) * 100}%` }} />
        ))}
        <span className="absolute inset-y-0 bg-violet-300" style={{ left: `${min * 100}%`, right: `${(1 - max) * 100}%` }} />
        {WEARS.slice(1).map((wear) => (
          <span key={wear.name} className="absolute inset-y-0 border-l-2 border-zinc-950" style={{ left: `${wear.min * 100}%` }} />
        ))}
      </div>
      <div className="mt-bound flex">
        {WEARS.map((wear) => (
          <span key={wear.name} className={`text-center ${wear.max > min && wear.min < max ? '' : 'text-zinc-400'}`} style={{ width: `${(wear.max - wear.min) * 100}%` }}>
            {shortWear(wear.name)}
          </span>
        ))}
      </div>
    </div>
  );
}
