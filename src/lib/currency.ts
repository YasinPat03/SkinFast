// The currencies prices can be shown in. Everything is stored and calculated in US
// cents; this only decides what people read. Safe to import from the browser.

export interface Currency {
  code: string;
  // How much of it one US dollar buys.
  rate: number;
}

export const USD: Currency = { code: 'USD', rate: 1 };

// Name, then the countries (ISO 3166) that see it first. US dollars are for
// everyone else, and for visitors whose country isn't known.
export const CURRENCIES: Record<string, { name: string; countries: string }> = {
  ARS: { name: 'Argentine peso', countries: 'AR' },
  AUD: { name: 'Australian dollar', countries: 'AU CC CX KI NF NR TV' },
  BRL: { name: 'Brazilian real', countries: 'BR' },
  GBP: { name: 'British pound', countries: 'GB GG IM JE' },
  CAD: { name: 'Canadian dollar', countries: 'CA' },
  CLP: { name: 'Chilean peso', countries: 'CL' },
  CNY: { name: 'Chinese yuan', countries: 'CN' },
  COP: { name: 'Colombian peso', countries: 'CO' },
  CRC: { name: 'Costa Rican colón', countries: 'CR' },
  CZK: { name: 'Czech koruna', countries: 'CZ' },
  DKK: { name: 'Danish krone', countries: 'DK FO GL' },
  AED: { name: 'Emirati dirham', countries: 'AE' },
  EUR: { name: 'Euro', countries: 'AD AT AX BE BG BL CY DE EE ES FI FR GF GP GR HR IE IT LT LU LV MC ME MF MQ MT NL PM PT RE SI SK SM VA XK YT' },
  HKD: { name: 'Hong Kong dollar', countries: 'HK' },
  HUF: { name: 'Hungarian forint', countries: 'HU' },
  ISK: { name: 'Icelandic króna', countries: 'IS' },
  INR: { name: 'Indian rupee', countries: 'IN' },
  IDR: { name: 'Indonesian rupiah', countries: 'ID' },
  ILS: { name: 'Israeli shekel', countries: 'IL PS' },
  JPY: { name: 'Japanese yen', countries: 'JP' },
  KZT: { name: 'Kazakhstani tenge', countries: 'KZ' },
  KWD: { name: 'Kuwaiti dinar', countries: 'KW' },
  MYR: { name: 'Malaysian ringgit', countries: 'MY' },
  MXN: { name: 'Mexican peso', countries: 'MX' },
  NZD: { name: 'New Zealand dollar', countries: 'CK NU NZ PN TK' },
  NOK: { name: 'Norwegian krone', countries: 'NO SJ' },
  PEN: { name: 'Peruvian sol', countries: 'PE' },
  PHP: { name: 'Philippine peso', countries: 'PH' },
  PLN: { name: 'Polish zloty', countries: 'PL' },
  QAR: { name: 'Qatari riyal', countries: 'QA' },
  RON: { name: 'Romanian leu', countries: 'RO' },
  RUB: { name: 'Russian ruble', countries: 'RU' },
  SAR: { name: 'Saudi riyal', countries: 'SA' },
  RSD: { name: 'Serbian dinar', countries: 'RS' },
  SGD: { name: 'Singapore dollar', countries: 'SG' },
  ZAR: { name: 'South African rand', countries: 'ZA' },
  KRW: { name: 'South Korean won', countries: 'KR' },
  SEK: { name: 'Swedish krona', countries: 'SE' },
  CHF: { name: 'Swiss franc', countries: 'CH LI' },
  TWD: { name: 'Taiwan dollar', countries: 'TW' },
  THB: { name: 'Thai baht', countries: 'TH' },
  TRY: { name: 'Turkish lira', countries: 'TR' },
  UAH: { name: 'Ukrainian hryvnia', countries: 'UA' },
  UYU: { name: 'Uruguayan peso', countries: 'UY' },
  USD: { name: 'US dollar', countries: 'US' },
  VND: { name: 'Vietnamese dong', countries: 'VN' },
};

const BY_COUNTRY = new Map(Object.entries(CURRENCIES).flatMap(([code, { countries }]) => countries.split(' ').map((country) => [country, code] as const)));

export function currencyOfCountry(country: string | null): string {
  return BY_COUNTRY.get(country?.toUpperCase() ?? '') ?? USD.code;
}

// A US cent is worth a whole unit or more, so decimals would only look precise.
export const hasDecimals = ({ rate }: Currency) => rate < 100;

// What someone types in a price filter. Addresses hold US dollars, so a link shows
// the same skins to everyone. Text that isn't an amount is passed on as it is.
export function toDollarText(text: string, { rate }: Currency): string {
  const amount = Number(text);
  return rate === 1 || !text.trim() || !Number.isFinite(amount) ? text : String(Number((amount / rate).toFixed(6)));
}

export function fromDollarText(text: string, currency: Currency): string {
  const amount = Number(text);
  return currency.rate === 1 || !text.trim() || !Number.isFinite(amount) ? text : String(Number((amount * currency.rate).toFixed(hasDecimals(currency) ? 2 : 0)));
}

// ── What the browser remembers ──────────────────────────────────────

// Answer of /api/currency: the currency of the visitor's country and today's rates.
export interface CurrencyAnswer {
  local: string;
  rates: Record<string, number>;
}

export interface SavedCurrency extends CurrencyAnswer {
  // Set once someone picks one themselves; it then wins over their country's.
  chosen: string | null;
  at: number;
}

export const CURRENCY_KEY = 'currency';
// Rates are asked for again after the first, and no longer used after the second.
export const RATES_FRESH_MS = 12 * 60 * 60 * 1000;
export const RATES_USABLE_MS = 7 * 24 * 60 * 60 * 1000;

// Pages are cached for everyone and arrive with US dollars in them. This runs before
// anything is drawn and hides those prices (see globals.css) if they are about to
// change, so nobody reads a figure that is then swapped for another.
export const CURRENCY_BOOT_SCRIPT = `(function(){var s=null;try{s=JSON.parse(localStorage.getItem("${CURRENCY_KEY}"))}catch(e){}
var age=s?Date.now()-s.at:Infinity;
if(!(age<${RATES_USABLE_MS})||(s.chosen||s.local)!=="USD")document.documentElement.setAttribute("data-converting","");
if(!(age<${RATES_FRESH_MS})){window.__currency=fetch("/api/currency").then(function(r){if(!r.ok)throw new Error(r.status);return r.json()});window.__currency.catch(function(){})}})()`;
