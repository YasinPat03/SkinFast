import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isSouvenirPackage, withoutCraftedSouvenirs } from '../src/lib/souvenir';

test('only souvenir and souvenir highlight packages count as a souvenir source', () => {
  assert.equal(isSouvenirPackage('ESL One Cologne 2014 Cobblestone Souvenir Package'), true);
  assert.equal(isSouvenirPackage('Budapest 2025 Nuke Souvenir Highlight Package'), true);
  assert.equal(isSouvenirPackage('Operation Phoenix Weapon Case'), false);
  assert.equal(isSouvenirPackage('Anubis Collection Package'), false);
  assert.equal(isSouvenirPackage('X-Ray P250 Package'), false);
});

test('souvenir variants are dropped unless the skin came from a souvenir package', () => {
  const variants = [
    { name: 'normal', is_souvenir: false },
    { name: 'souvenir', is_souvenir: true },
  ];
  assert.deepEqual(withoutCraftedSouvenirs(variants, [{ name: 'Operation Phoenix Weapon Case' }]), [variants[0]]);
  assert.deepEqual(withoutCraftedSouvenirs(variants, []), [variants[0]]);
  assert.deepEqual(withoutCraftedSouvenirs(variants, [{ name: 'DreamHack 2013 Souvenir Package' }]), variants);
});
