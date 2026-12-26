// Readable addresses. Safe to import from the browser.

// The only names in the game that differ in nothing but a Japanese numeral.
const NUMERALS: Record<string, string> = { 壱: '1', 弐: '2' };

// "The Dust 2 Collection" -> "the-dust-2-collection".
export function slugOf(name: string): string {
  return name
    .replace(/[壱弐]/g, (numeral) => NUMERALS[numeral])
    // "Jörmungandr" -> "jormungandr", not "j-rmungandr".
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

// "★ Karambit | Doppler" -> "/skin/karambit-doppler".
export function skinHref(name: string): string {
  return `/skin/${slugOf(name)}`;
}
