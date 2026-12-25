import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { cn } from '../src/lib/utils';

const css = readFileSync('src/app/globals.css', 'utf8');
const names = [...css.matchAll(/--spacing-([a-z-]+): var\(--space-\1\)/g)].map((match) => match[1]);

// Token values in px at the default font size, for narrow and wide screens.
function readTokens(block: string): Record<string, number> {
  return Object.fromEntries(
    [...block.matchAll(/--space-([a-z-]+): --spacing\(([\d.]+)\)/g)].map((match) => [match[1], Number(match[2]) * 4]),
  );
}
const [narrowCss, wideCss] = css.split('@media (width >= 40rem)');
const narrow = readTokens(narrowCss);
const wide = { ...narrow, ...readTokens(wideCss) };

test('every spacing token has a value and is a multiple of 4', () => {
  assert.match(css, /--spacing: 0\.25rem;/);
  assert.deepEqual(Object.keys(narrow).sort(), [...names].sort());
  for (const value of [...Object.values(narrow), ...Object.values(wide)]) assert.equal(value % 4, 0);
});

test('tokens keep the proximity and nesting order at both sizes', () => {
  for (const size of [narrow, wide]) {
    const gaps = ['bound', 'related', 'sibling', 'group', 'section', 'region'].map((name) => size[name]);
    for (let i = 1; i < gaps.length; i++) assert.ok(gaps[i] > gaps[i - 1], `gap ${i} must exceed the closer one`);

    const insets = ['page', 'panel', 'card', 'item', 'tag'].map((name) => size[name]);
    for (let i = 1; i < insets.length; i++) assert.ok(insets[i] <= insets[i - 1], `inset ${i} must not exceed its parent`);
  }
});

test('components space things with tokens only', () => {
  const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((file) => /\.(tsx|css)$/.test(file));
  const utility = /(?<=[\s"'`:])-?(?:[pm][trblxyse]?|gap(?:-[xy])?|space-[xy]|scroll-[pm][trblxy]?)-(\[[^\]\s]+\]|\(?[\w.-]+\)?)(?=[\s"'`;])/g;
  // The header height clears the fixed header, so it is a size, not a relationship.
  const allowed = new Set([...names, '0', 'auto', '(--header-height)']);
  const problems: string[] = [];

  for (const file of files) {
    const source = readFileSync(join('src', file), 'utf8');
    for (const [found, value] of source.matchAll(utility)) {
      if (!allowed.has(value) && !value.startsWith('[calc(var(--space-')) problems.push(`${file}: ${found}`);
    }
    // Half steps would leave the 4px grid.
    for (const [found] of source.matchAll(/(?<=[\s"'`:])-?[a-z][a-z-]*-\d+\.5(?=[\s"'`;])/g)) problems.push(`${file}: ${found}`);
  }
  assert.deepEqual(problems, []);
});

test('cn lets a later spacing token replace an earlier one', () => {
  for (const name of names) assert.equal(cn('px-4', `px-${name}`), `px-${name}`);
});
