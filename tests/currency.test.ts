import assert from 'node:assert/strict';
import test from 'node:test';
import { CURRENCIES, currencyOfCountry, fromDollarText, toDollarText, USD } from '../src/lib/currency';
import { currencySymbol, formatPrice, formatSignedPrice } from '../src/lib/format';
import { readRates } from '../src/lib/market/exchange-rates';
import { niceTicks } from '../src/lib/market/series';

const EUR = { code: 'EUR', rate: 0.93578 };
const PLN = { code: 'PLN', rate: 4.1613 };
const JPY = { code: 'JPY', rate: 162.57 };
const VND = { code: 'VND', rate: 25972 };

test('a country picks its own currency, and no country means US dollars', () => {
  assert.equal(currencyOfCountry('DE'), 'EUR');
  assert.equal(currencyOfCountry('gb'), 'GBP');
  assert.equal(currencyOfCountry('CA'), 'CAD');
  for (const country of [null, '', 'US', 'XX', 'T1']) assert.equal(currencyOfCountry(country), 'USD');
});

test('no country is listed under two currencies', () => {
  const countries = Object.values(CURRENCIES).flatMap((entry) => entry.countries.split(' '));
  assert.equal(new Set(countries).size, countries.length);
  for (const country of countries) assert.match(country, /^[A-Z]{2}$/);
});

test('dollars read as before', () => {
  assert.equal(formatPrice(123456), '$1,234.56');
  assert.equal(formatPrice(null), '–');
  assert.equal(formatSignedPrice(-150), '\u2212$1.50');
  assert.equal(formatSignedPrice(150), '+$1.50');
  assert.equal(formatPrice(100, USD, 'short'), '$1');
  assert.equal(formatPrice(97550, USD, 'whole'), '$976');
});

test('other currencies are converted, with decimals only where they mean something', () => {
  assert.equal(formatPrice(1000, EUR), '€9.36');
  assert.equal(formatPrice(100, EUR, 'short'), '€0.94');
  assert.equal(formatPrice(0, EUR, 'short'), '€0');
  assert.equal(formatPrice(3, JPY), '¥5');
  assert.equal(formatPrice(1000, VND), '₫259,720');
  assert.equal(formatSignedPrice(-1000, JPY), '\u2212¥1,626');
});

test('a symbol several currencies share names the one it is', () => {
  const symbols = Object.keys(CURRENCIES).map((code) => currencySymbol({ code, rate: 1 }));
  assert.equal(new Set(symbols).size, symbols.length);
  assert.equal(currencySymbol({ code: 'CAD', rate: 1.4 }), 'CA$');
  assert.equal(currencySymbol(USD), '$');
});

test('a typed amount survives the trip through an address in dollars', () => {
  for (const currency of [USD, EUR, PLN, JPY, VND]) {
    for (const text of ['1', '10', '25', '1500', '250000']) assert.equal(fromDollarText(toDollarText(text, currency), currency), text);
  }
  assert.equal(fromDollarText(toDollarText('7.5', PLN), PLN), '7.5');
  // Left for the form to complain about, or to treat as empty.
  assert.equal(toDollarText('abc', EUR), 'abc');
  assert.equal(toDollarText('', EUR), '');
});

test('only usable rates of currencies we offer are kept', () => {
  assert.deepEqual(readRates([
    { base: 'USD', quote: 'EUR', rate: 0.93 }, { base: 'USD', quote: 'BTC', rate: 0.00001 },
    { base: 'USD', quote: 'GBP', rate: 0 }, { base: 'EUR', quote: 'PLN', rate: 4.4 },
  ]), { EUR: 0.93 });
  assert.throws(() => readRates({ message: 'not found' }));
});

test('a price scale never repeats a label when there are no decimals', () => {
  for (const [min, max] of [[400, 600], [500, 500]]) {
    const labels = niceTicks(min, max, 100).map((tick) => formatPrice(tick / JPY.rate, JPY));
    assert.equal(new Set(labels).size, labels.length);
  }
});
