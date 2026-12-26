import type { Metadata } from 'next';
import Link from 'next/link';
import { GUIDES, guideHref } from '@/lib/guides';
import { pageMetadata } from '@/lib/page-metadata';

export const metadata: Metadata = pageMetadata({
  title: 'CS2 Trade Up and Case Guides',
  description: 'Short guides to CS2 trade ups and cases: how the odds work, what Steam’s fees take, and what you end up with.',
  path: '/guides',
});

export default function GuidesPage() {
  return (
    <div className="flex flex-1 flex-col items-center p-page">
      <div className="panel w-full max-w-6xl overflow-clip">
        <div className="space-y-related p-panel">
          <h1 className="font-pixel text-pixel-1 text-white">Guides</h1>
          <p className="max-w-prose text-base text-pretty text-zinc-300">How trade ups and cases work, with the numbers behind them.</p>
        </div>
        <ul className="divide-y divide-white/10 border-t border-white/10">
          {GUIDES.map(({ slug, title, description }) => (
            <li key={slug}>
              <Link href={guideHref(slug)} className="group/row block space-y-bound px-panel py-item hover:bg-white/5 focus-visible:-outline-offset-2">
                <span className="block text-base font-medium text-white group-hover/row:underline">{title}</span>
                <span className="block max-w-prose text-sm text-pretty text-zinc-300">{description}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
