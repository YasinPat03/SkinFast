// Which skins count as souvenirs on this site.
//
// Since 2026-05-21 the Souvenir-O-Matic can turn any normal weapon into a
// souvenir, so the item metadata marks practically every skin as one. Only
// skins that dropped from a souvenir package are souvenirs in their own right;
// crafted ones (Souvenir AK-47 | Redline) are never priced, shown or used as
// trade-up inputs.
//
// Package membership is what tells them apart: "... Souvenir Package" and
// "... Souvenir Highlight Package". The two forms below must stay equivalent.

export const SOUVENIR_PACKAGE_SQL_PATTERN = '%Souvenir%Package';

export function isSouvenirPackage(crateName: string): boolean {
  return /Souvenir.*Package$/.test(crateName);
}

// Drops crafted souvenirs from a skin's variants, given the crates it comes in.
export function withoutCraftedSouvenirs<T extends { is_souvenir: boolean }>(
  variants: T[],
  crates: { name: string }[],
): T[] {
  return crates.some((crate) => isSouvenirPackage(crate.name))
    ? variants
    : variants.filter((variant) => !variant.is_souvenir);
}
