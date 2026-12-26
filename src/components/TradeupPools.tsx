'use client';

import Link from 'next/link';
import { ChevronDown } from '@keyline-icons/react/sharp/icons/chevron-down';
import OpenDetails from '@/components/OpenDetails';
import SkinImage from '@/components/SkinImage';
import { pluralize } from '@/lib/format';
import { skinHref } from '@/lib/slug';
import type { PackedPools } from '@/lib/tradeup/pools';

// Which skins can go in and what can come out, for each source of this skin.
export default function TradeupPools({ skins, pools }: PackedPools) {
  if (pools.length === 0) return null;
  return (
    <div className="divide-y divide-white/10 border-t border-white/10">
      {pools.map((pool) => (
        <OpenDetails
          key={pool.id}
          className="text-sm"
          summary={
            <summary className="flex min-h-11 flex-wrap items-center gap-x-related py-item text-zinc-300 hover:text-white">
              <ChevronDown className="chevron size-4 text-zinc-400" />
              <span className="font-medium text-zinc-100">{pool.name}</span>
              <span>{pluralize(pool.inputs.length, 'input')}, {pluralize(pool.outputs.length, 'possible result')}</span>
            </summary>
          }
        >
          {() => (
            <div className="grid gap-section pb-panel lg:grid-cols-2">
              <div>
                <h3 className="font-medium text-white">Goes in</h3>
                <ul className="mt-related grid gap-x-group sm:grid-cols-2">
                  {pool.inputs.map((id) => <PoolItem key={id} skin={skins[id]} />)}
                </ul>
                {pool.inputs.length === 0 && <p className="mt-related text-zinc-400">No inputs are listed right now.</p>}
                {pool.unlistedInputs > 0 && (
                  <p className="mt-related text-zinc-400">{pluralize(pool.unlistedInputs, 'more input')} with no listing left out.</p>
                )}
              </div>
              <div>
                <h3 className="font-medium text-white">Can come out</h3>
                <ul className="mt-related grid gap-x-group sm:grid-cols-2">
                  {pool.outputs.map(({ id, note }) => <PoolItem key={id} skin={skins[id]} note={note} />)}
                </ul>
              </div>
            </div>
          )}
        </OpenDetails>
      ))}
    </div>
  );
}

function PoolItem({ skin, note }: { skin: PackedPools['skins'][string]; note?: string }) {
  return (
    <li>
      <Link href={skinHref(skin.name)} prefetch={false} className="flex min-h-11 items-center gap-related py-bound text-zinc-200 hover:text-white hover:underline">
        <SkinImage src={skin.image} width={48} height={36} />
        <span className="min-w-0">
          {skin.name}{skin.phases && ' (any phase)'}
          {note && <span className="block text-zinc-400">{note}</span>}
        </span>
      </Link>
    </li>
  );
}
