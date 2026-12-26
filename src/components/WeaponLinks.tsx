import Link from 'next/link';
import { weaponHref, weaponPagesOf } from '@/lib/explore';
import type { Catalog } from '@/lib/tradeup/catalog';

// Every weapon's own page, by group.
export default function WeaponLinks({ catalog }: { catalog: Catalog }) {
  const groups = weaponPagesOf(catalog).filter((page) => page.weapons);
  return (
    <section className="space-y-group border-t border-white/10 p-panel">
      <h2 className="text-base font-medium text-white">Skins by weapon</h2>
      <dl className="divide-y divide-white/10 text-sm">
        {groups.map(({ name, weapons }) => (
          <div key={name} className="grid gap-x-group py-item-y sm:grid-cols-[8rem_minmax(0,1fr)]">
            <dt><WeaponLink name={name} className="font-medium text-white" /></dt>
            <dd className="flex flex-wrap gap-x-group">
              {weapons!.map((weapon) => <WeaponLink key={weapon} name={weapon} className="text-zinc-300" />)}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function WeaponLink({ name, className }: { name: string; className: string }) {
  return <Link href={weaponHref(name)} prefetch={false} className={`inline-flex min-h-11 items-center underline-offset-4 hover:text-white hover:underline ${className}`}>{name}</Link>;
}
