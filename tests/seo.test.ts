import assert from 'node:assert/strict';
import { test } from 'node:test';
import { casesOf, findSkin, findWeaponPage, lastSaleOf, skinPath, weaponPagesOf, weaponTitle } from '../src/lib/explore';
import { GUIDES } from '../src/lib/guides';
import { pageMetadata } from '../src/lib/page-metadata';
import { skinHref, slugOf } from '../src/lib/slug';
import { steamImage, steamSrcSet } from '../src/lib/steam-image';
import { TIER_CHANCES, chanceOf } from '../src/lib/tradeup/cases';
import { describeEligibility } from '../src/lib/tradeup/eligibility';
import { packPools } from '../src/lib/tradeup/pools';
import { fixtureCatalog } from './helpers/catalog-fixture';

test('addresses: names become plain words', () => {
  assert.equal(skinHref('AK-47 | Redline'), '/skin/ak-47-redline');
  assert.equal(skinHref('★ Karambit | Doppler'), '/skin/karambit-doppler');
  assert.equal(slugOf('AUG | Flame Jörmungandr'), 'aug-flame-jormungandr');
  assert.equal(slugOf('MAC-10 | Saibā Oni'), 'mac-10-saiba-oni');
  assert.equal(slugOf('M4A4 | 龍王 (Dragon King)'), 'm4a4-dragon-king');
  // These two differ in nothing but the numeral.
  assert.equal(slugOf('Desert Eagle | Sunset Storm 壱'), 'desert-eagle-sunset-storm-1');
  assert.equal(slugOf('Desert Eagle | Sunset Storm 弐'), 'desert-eagle-sunset-storm-2');
});

test('addresses: every skin is found under its own, and phases share one', () => {
  const catalog = fixtureCatalog();
  for (const item of catalog.items.values()) assert.equal(findSkin(catalog, skinPath(catalog, item).replace('/skin/', '')), item);
  const phases = ['k-dop-1', 'k-dop-2', 'k-dop-3'].map((id) => skinPath(catalog, catalog.itemBySkinId.get(id)!));
  assert.deepEqual(new Set(phases), new Set(['/skin/karambit-doppler']));
  assert.equal(findSkin(catalog, 'nope'), null);
});

test('addresses: two names that shorten to the same words can both be reached', () => {
  const catalog = fixtureCatalog((rows) => {
    const [skin] = rows.skins;
    rows.skins.push({ ...skin, id: 'twin', name: `${skin.name}!` });
  });
  const twin = catalog.itemBySkinId.get('twin')!;
  assert.notEqual(findSkin(catalog, slugOf(twin.name)), twin);
  assert.equal(skinPath(catalog, twin), '/skin/twin');
});

test('weapons: every skin is on the page of its weapon and of its group', () => {
  const catalog = fixtureCatalog();
  const pages = weaponPagesOf(catalog);
  assert.equal(new Set(pages.map((page) => page.slug)).size, pages.length);
  for (const { weaponName, name } of catalog.items.values()) {
    const page = findWeaponPage(catalog, slugOf(weaponName));
    assert.ok(page, `${name} has no weapon page`);
    assert.ok(findWeaponPage(catalog, slugOf(page.group))?.weapons?.includes(weaponName), `${name} is in no group`);
  }
  assert.equal(weaponTitle(findWeaponPage(catalog, 'ak-47')!), 'AK-47 skins');
  assert.equal(weaponTitle(findWeaponPage(catalog, 'rifles')!), 'Rifle skins');
  assert.equal(weaponTitle(findWeaponPage(catalog, 'knives')!), 'Knives');
  assert.equal(findWeaponPage(catalog, 'nope'), null);
});

test('metadata: the preview matches the page and never falls back to another', () => {
  const plain = pageMetadata({ title: 'Thing', description: 'About it.', path: '/thing' });
  assert.equal(plain.title, 'Thing | SkinFast');
  assert.equal(plain.openGraph?.title, plain.title);
  assert.equal(plain.twitter?.title, plain.title);
  assert.equal(plain.alternates?.canonical, '/thing');
  assert.match(JSON.stringify(plain.openGraph?.images), /share\.png/);

  const item = pageMetadata({ title: 'Thing', description: 'About it.', path: '/thing', image: { url: 'https://x/y.png', alt: 'Y' } });
  assert.doesNotMatch(JSON.stringify(item), /share\.png/);
  assert.equal(new Set(GUIDES.map((guide) => guide.slug)).size, GUIDES.length);
});

test('sitemap: a page is dated by the latest sale it shows', () => {
  const catalog = fixtureCatalog();
  const items = [...catalog.items.values()];
  const dates = items.flatMap((item) => item.variants.flatMap((variant) => variant.lastSaleAt ?? []));
  assert.equal(lastSaleOf(items), dates.length > 0 ? dates.sort().at(-1) : undefined);
  assert.equal(lastSaleOf([]), undefined);
});

test('pictures: Steam is asked for the size shown, others are left alone', () => {
  const art = 'https://community.akamai.steamstatic.com/economy/image/abc-123_x';
  assert.equal(steamImage(art, 48, 36), `${art}/48fx36f`);
  assert.equal(steamSrcSet(art, 48, 36), `${art}/48fx36f 1x, ${art}/96fx72f 2x`);
  // Steam has nothing sharper than its original.
  assert.equal(steamSrcSet(art, 400, 300), `${art}/400fx300f 1x, ${art} 2x`);
  const icon = 'https://cdn.steamstatic.com/apps/730/icons/set.png';
  assert.equal(steamImage(icon, 48, 36), icon);
  assert.equal(steamSrcSet(icon, 48, 36), undefined);
});

test('case odds: the guide’s table adds up and matches what a case uses', () => {
  const total = [...TIER_CHANCES.values()].reduce((sum, chance) => sum + chance, 0);
  assert.ok(Math.abs(total - 1) < 1e-9);
  const published = [79.92, 15.98, 3.2, 0.64, 0.26];
  assert.deepEqual([...TIER_CHANCES.values()].map((chance) => Math.round(chance * 10_000) / 100), published);
  assert.ok(casesOf(fixtureCatalog()).every((box) => box.rare.every((item) => chanceOf(box, item) > 0)));
});

test('pools: packing keeps every input, result and note', () => {
  const { collections } = describeEligibility(fixtureCatalog(), 'k-dop-1');
  const { skins, pools } = packPools('k-dop-1', collections!);
  assert.deepEqual(pools.map((pool) => pool.inputs.map((id) => skins[id].name)), collections!.map((entry) => entry.input_skins.map((skin) => skin.name)));
  assert.deepEqual(pools.map((pool) => pool.outputs.map(({ id }) => skins[id].name)), collections!.map((entry) => entry.output_skins.map((skin) => skin.name)));
  assert.equal(pools[0].outputs.find(({ id }) => id === 'k-dop-2')?.note, 'This skin');
  assert.equal(skins['k-dop-2'].phases, true);
});
