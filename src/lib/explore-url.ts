// Addresses of the skins page. Safe to import from the browser.

export type ExploreValues = Record<'q' | 'weapon' | 'rarity' | 'wear' | 'kind' | 'min' | 'max' | 'sort', string>;

export function exploreHref(values: Partial<ExploreValues>, page = 1): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) if (value.trim()) params.set(key, value.trim());
  if (page > 1) params.set('page', String(page));
  return params.size > 0 ? `/skins?${params}` : '/skins';
}
