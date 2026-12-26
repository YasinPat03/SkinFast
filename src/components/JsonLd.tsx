import { SITE_NAME, SITE_URL } from '@/lib/page-metadata';

// Facts about a page in the form search engines read (schema.org).
export default function JsonLd({ data }: { data: Record<string, unknown> }) {
  return (
    <script
      type="application/ld+json"
      // "<" is escaped so no name can close the script early.
      dangerouslySetInnerHTML={{ __html: JSON.stringify({ '@context': 'https://schema.org', ...data }).replace(/</g, '\\u003c') }}
    />
  );
}

// Where a page sits in the site, from the top down. The home page is added here.
export function BreadcrumbJsonLd({ trail }: { trail: { name: string; path: string }[] }) {
  return (
    <JsonLd
      data={{
        '@type': 'BreadcrumbList',
        itemListElement: [{ name: SITE_NAME, path: '' }, ...trail].map(({ name, path }, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          name,
          item: `${SITE_URL}${path}`,
        })),
      }}
    />
  );
}
