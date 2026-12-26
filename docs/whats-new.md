# What was built (December 2026)

Commit `18980be`. This is the list of what changed. For why, and the numbers behind
it, see [product.md](product.md).

## The three new tables

The new features store data in three tables. They were added to the live database on
25 December 2026. Pushing code doesn't change a database, so any other copy needs
them created once: open the project in Supabase, go to **SQL Editor**, paste this and
press **Run**.

```sql
CREATE TABLE IF NOT EXISTS market_stats (
  market_hash_name TEXT PRIMARY KEY,
  usual_cents INTEGER NOT NULL,
  sold_30d INTEGER NOT NULL,
  change_30d REAL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS price_history (
  skin_name TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS order_books (
  market_hash_name TEXT PRIMARY KEY,
  asks INTEGER[] NOT NULL,
  listings INTEGER NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

If Supabase warns that the tables have no Row Level Security, pick the option that
enables it. The site still works, as long as `DATABASE_URL` uses the default
`postgres` user, and nobody else can reach the tables through Supabase's public API.

It only adds empty tables. It doesn't change or delete anything you have, and
running it twice does no harm. The price sync fills them from then on.

`npx tsx scripts/apply-schema.ts` does the same from a terminal, for the database in
`DATABASE_URL`. On this computer that is the test database, not the live one.

Until the tables exist the site works, but price history, sales counts, checked
costs and case prices stay empty.

## New pages

| Page | What it does |
| --- | --- |
| `/skins` | Every skin, with filters for weapon, rarity, wear, version and price. Sorts by most sold, furthest below usual price, rising, falling, cheapest and dearest. |
| `/collections` | Every collection that has skins. Each one shows its skins by rarity, what one of each costs, and its best trade ups. |
| `/cases` | Every case, ranked by how much of your money an opening gives back. Each one shows the odds, what each rarity is worth and where the money comes from. |
| `/tradeups/build` | The contract builder. Add any skins, set floats if you like, and see cost, outcomes and what you keep. The link holds the whole contract. |

## Changed pages

- **Home:** best trade ups, skins below their usual price and skins that are rising, under the search.
- **Skin pages:** a price history chart, usual price, copies sold, links to the collection and case, and the odds of unboxing the skin.
- **Trade ups:** every figure is after Steam's fees. Unchecked costs say "estimate". Outcomes that rarely sell carry a warning. Contracts open in the builder.
- **Header:** links to all of the above, with a menu on phones and small screens.

## Mixed contracts on the leaderboard

Added after the rest. `/tradeups` now also lists contracts that mix different skins from
any number of collections, next to the ones made of a single skin.

- "Skins in the contract" switches between all contracts, one skin and mixed.
- Opening a mix shows what to buy: each skin with its copies, wear, collection, cost and Steam link.
- "Open in builder" fills in the whole mix, with floats where they matter.
- Mixes also show up on the home page and on the pages of the collections they use.

It needs no new tables. How it works is in [product.md](product.md), section 7.

## Being found in search

- **Skin addresses are readable:** `/skin/ak-47-redline` instead of `/skin/skin-…`. Old links redirect.
  Each phase of a Doppler keeps its own page under its id and points search engines to the main one.
- **`/skins/[weapon]`:** a page for every weapon and group, such as `/skins/ak-47` and `/skins/knives`.
- **`/guides`:** how trade ups work, why most lose money, and case odds.
- **Titles, descriptions and link previews** all come from `src/lib/page-metadata.ts`.
- **The sitemap** lists each skin once, with the date of its last sale.
- **Lighter pages:** Steam sends pictures at the size they're shown, and rows on `/tradeups` and
  skin pages draw their contents when opened.

None of it needs a change to the database.

## Under the hood

| What | Where |
| --- | --- |
| Steam's fees, to the cent | `src/lib/market/fees.ts` |
| What several copies really cost | `src/lib/market/lot.ts` |
| Reading Steam's listings for the best contracts and for cases | `src/lib/market/depth.ts` |
| Usual price, sales counts and stored history | `src/lib/market/history.ts` |
| Reading and writing the three new tables | `src/lib/market/insight-store.ts` |
| Finding the best mixes | `src/lib/tradeup/mixes.ts` |
| Contract builder and its links | `src/lib/tradeup/builder.ts`, `build-url.ts` |
| Case odds and value | `src/lib/tradeup/cases.ts` |
| Skin filters, collections and cases | `src/lib/explore.ts` |

New addresses for the browser: `/api/skin/[id]/history`, `/api/tradeup/build` and
`/api/tradeup/options`.

The price sync does two extra Steam requests per run, before its usual work. Set
`DEPTH_CHECKS_PER_RUN` to change that.

## Limits to know about

- Data fills in gradually after the tables are added, as the sync goes round the catalog.
- Case values rely on wear odds measured by players. Valve doesn't publish them.
- Skins that sell under 10 times a month are hard to price: about 18% off on average.
- The hourly price refresh is estimated to read 1.1 GB a month from Supabase, up from 0.5 GB.

## Tests

117 tests, run with `npm test`. They need no database.
