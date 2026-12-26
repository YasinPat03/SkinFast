// The guides, in reading order.

export interface Guide {
  slug: string;
  title: string;
  description: string;
  // When its text was last checked against the game and our own figures.
  checked: string;
}

export const GUIDES: Guide[] = [
  {
    slug: 'how-trade-ups-work',
    title: 'How CS2 trade ups work',
    description: 'What goes into a CS2 trade up contract, what can come out, and how the odds and the float of the result are worked out.',
    checked: '2026-12-25',
  },
  {
    slug: 'trade-up-profit',
    title: 'Why most trade ups lose money',
    description: 'We checked 2,348 CS2 trade up contracts. 124 looked profitable and 17 still were after Steam’s fees. Here is where the money goes.',
    checked: '2026-12-25',
  },
  {
    slug: 'case-odds',
    title: 'CS2 case odds',
    description: 'The odds of each rarity in a CS2 case, how many cases a knife takes, and what it costs to get there.',
    checked: '2026-12-25',
  },
];

export function guideOf(slug: string): Guide {
  const guide = GUIDES.find((entry) => entry.slug === slug);
  if (!guide) throw new Error(`No guide called ${slug}`);
  return guide;
}

export const guideHref = (slug: string) => `/guides/${slug}`;
