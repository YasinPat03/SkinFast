import type { ReactNode } from 'react';
import Link from 'next/link';
import SkinImage from '@/components/SkinImage';
import { rarityColor, splitSkinName } from '@/lib/skin-display';

export function TileGrid({ children }: { children: ReactNode }) {
  return <ul className="tile-grid grid grid-cols-2 overflow-clip sm:grid-cols-3 lg:grid-cols-4">{children}</ul>;
}

// A skin in a grid: picture, name, and whatever figures the page is about.
export default function SkinTile({ href, name, label, image, rarityId, eager = false, children }: {
  href: string;
  name: string;
  // The small line above the name, when it isn't the weapon.
  label?: string;
  image: string | null;
  rarityId: string;
  eager?: boolean;
  children: ReactNode;
}) {
  const [weapon, finish] = splitSkinName(name);
  return (
    <li>
      <Link href={href} prefetch={false} className="group/tile flex h-full flex-col gap-related p-card tabular-nums hover:bg-white/5 focus-visible:-outline-offset-2">
        <SkinImage src={image} width={192} height={144} eager={eager} className="mx-auto h-auto w-full max-w-48" />
        <span className="block text-sm text-zinc-400">{label ?? weapon ?? 'Knife'}</span>
        <span className="flex items-baseline gap-related text-base font-medium text-white">
          <span aria-hidden className="size-2 shrink-0" style={{ background: rarityColor(rarityId) }} />
          <span className="min-w-0 group-hover/tile:underline">{finish}</span>
        </span>
        <span className="mt-auto block text-sm text-zinc-300">{children}</span>
      </Link>
    </li>
  );
}
