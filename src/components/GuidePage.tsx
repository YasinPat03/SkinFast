import type { ReactNode } from 'react';
import Link from 'next/link';
import JsonLd, { BreadcrumbJsonLd } from '@/components/JsonLd';
import { type Guide, GUIDES, guideHref } from '@/lib/guides';
import { SITE_NAME, SITE_URL } from '@/lib/page-metadata';

const monthOf = (date: string) => new Date(date).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });

// A guide: the short answer first, then one section per question.
export default function GuidePage({ guide, answer, children }: { guide: Guide; answer: ReactNode; children: ReactNode }) {
  const others = GUIDES.filter((other) => other.slug !== guide.slug);
  return (
    <div className="flex flex-1 flex-col items-center p-page">
      <BreadcrumbJsonLd trail={[{ name: 'Guides', path: '/guides' }, { name: guide.title, path: guideHref(guide.slug) }]} />
      <JsonLd
        data={{
          '@type': 'Article',
          headline: guide.title,
          description: guide.description,
          dateModified: guide.checked,
          image: `${SITE_URL}/share.png`,
          author: { '@type': 'Organization', name: SITE_NAME, url: SITE_URL },
        }}
      />
      <article className="panel w-full max-w-6xl divide-y divide-white/10">
        <header className="space-y-related p-panel">
          <h1 className="font-pixel text-pixel-1 text-balance text-white">{guide.title}</h1>
          <div className="max-w-prose space-y-related text-base text-pretty text-zinc-300">{answer}</div>
          <p className="text-sm text-zinc-400">Last checked {monthOf(guide.checked)}.</p>
        </header>
        {children}
        <nav aria-labelledby="more-guides" className="space-y-related p-panel text-sm">
          <h2 id="more-guides" className="text-base font-medium text-white">More guides</h2>
          <ul>
            {others.map(({ slug, title }) => (
              <li key={slug}><Link href={guideHref(slug)} className="text-action inline-flex min-h-11 items-center">{title}</Link></li>
            ))}
          </ul>
        </nav>
      </article>
    </div>
  );
}

// The question on the left and its answer on the right, from lg.
export function GuideSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-x-section gap-y-related p-panel lg:grid-cols-[16rem_minmax(0,1fr)]">
      <h2 className="text-base font-medium text-balance text-white">{title}</h2>
      <div className="max-w-prose space-y-group text-base text-pretty text-zinc-300 tabular-nums">{children}</div>
    </section>
  );
}

// Figures side by side: what it is, then one or more numbers.
export function GuideTable({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <table className="w-full text-sm tabular-nums">
      <thead className="border-b border-white/15 text-zinc-400">
        <tr>
          {head.map((label, index) => <th key={label} scope="col" className={`py-item-y font-medium ${index === 0 ? 'text-left' : 'pl-related text-right'}`}>{label}</th>)}
        </tr>
      </thead>
      <tbody className="divide-y divide-white/10">
        {rows.map(([name, ...figures], row) => (
          <tr key={row}>
            <th scope="row" className="py-item-y text-left font-medium text-white">{name}</th>
            {figures.map((figure, index) => <td key={head[index + 1]} className="py-item-y pl-related text-right">{figure}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
