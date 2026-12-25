# Why SkinFast is built the way it is

The bet: skin sites compete on how much they list. None of them is right about
the one question people ask before spending money, "what do I end up with?".
SkinFast answers that, shows how it got there, and says so when it isn't sure.

Everything below was measured on real data in December 2026, not assumed.

## 1. Every figure is after fees

Steam takes 5% plus 10% of what the seller gets, each rounded down, at least a
cent each. A $100 sale leaves $86.97. `market/fees.ts` follows Steam's own code to
the cent, which matters at the bottom of the market: a 3¢ sale leaves 1¢.

| Contracts that work with any float | Count |
| --- | --- |
| In the catalog | 2,348 |
| Shown as profitable before (no fees) | 124 |
| Still profitable after fees | 17 |

So 86% of what the leaderboard called profitable lost money.

## 2. Ten copies cost more than ten times the first

Every copy on Steam is its own listing. Buying the cheapest makes the next one
dearer. Across 78 contract inputs whose listings we read, a full contract cost
5% more than the lowest price suggests in the middle case, 19% more in one
case out of ten, and 94% more in the worst.

Reading one item's listings costs one request, and Steam allows about one every
15 seconds. All 16,000 are out of reach, but they aren't needed: assuming the
lowest price can only flatter a contract, so the best contracts by that estimate
include every contract that is really good. `market/depth.ts` reads those from the
top down. Flattered ones drop out, the next ones move up and get read. Two
requests per run keep the first page checked. The site says "estimate" next to
any cost it hasn't checked.

One example: ten R8 Revolver | Skull Crusher (Well-Worn) ranked second, at +$3.12 with a
100% chance of profit. Its real listings turned it into a loss, and it left the list.

## 3. A usual price that one odd sale can't move

Outcomes used to be priced at the average of the last five sales. We compared 11
rules by predicting the next three days' median price (42 skins, 277 versions,
1,771 predictions):

| Rule | Average error | More than 25% too high |
| --- | --- | --- |
| Average of the last 5 sales (before) | 13.9% | 9.8% |
| Median of the last 15 sales | 9.3% | 7.9% |
| Median of the last 30 days | 10.7% | 6.2% |
| Median of the last 15 sales, none over 60 days old (now) | 8.7% | 6.1% |

The 60-day limit is there because of skins that sell a few times a month: without
it, 15 sales reach back to another market, and the rule does worse than the old
one. Skins selling under 10 a month stay hard to price with any rule (about 18%
error), which is why slow outcomes carry a warning.

## 4. History that costs no extra requests

Steam's listing page, which we download for prices anyway, holds every sale since
the skin came out. We used to read five and throw the rest away. Now it feeds the
price chart, sales per month, "rising" and "below usual price". Stored as one
compressed row per skin: about 12 KB each, 23 MB for the whole catalog.

## 5. The contract builder

The finder answers "how do I get this skin?" and the leaderboard "what pays?".
The third question, "is the contract I have in mind any good?", had no answer.
The builder takes any mix, finished or not, with or without floats. The address
holds the whole contract, so a link is the contract, and its preview says what it
is worth. That is how it spreads: people argue about contracts in chats.

## 6. Cases, told straight

Case pages show what comes back per opening after fees, where that money comes
from, and the chance of coming out ahead. Only five older cases had been priced when this was
written. The best of them, eSports 2013 Winter Case, gives back 55% of what an
opening costs. The worst, Operation Bravo Case, gives back 21%.

The weakest input is wear odds, which Valve has never published. The page says so.
Terminals are left out: they show an offer and a price instead of taking a key.

## Turned down, and why

- **Inventory import.** Steam limits those requests per address, the same limit the
  price sync lives on. It would put the prices at risk. Needs its own server first.
- **Float lookup by inspect link.** Needs logged-in game accounts running around the clock.
- **"Ahead after N contracts."** Repeating a contract uses up the cheap copies, so the
  tenth one is not the first one. The figure would be a lie.
- **Prices from other markets.** Useful, but each one needs an agreement or a key.
  Worth doing once the Steam figures are trusted.

## Next, in order

1. Price alerts ("tell me when it's 10% below usual"). The data is there; it needs accounts or email.
2. Contracts that mix two collections on the leaderboard. The finder already does this for one target skin.
3. A second market, to show where selling leaves you more than Steam does.

## Running it

- `npm run local` starts the site at `localhost:3000` with a test database on your own
  computer. Prices there are a snapshot, and nothing it does reaches the live site.
  Add `-- --db` to start only the database.
- `.env.local` points at that test database, so scripts in `scripts/` use it too.
- Checks run against a local Postgres or a dummy address, never the production database.
- After deploying: paste `src/lib/schema.sql` into the Supabase SQL Editor once. It adds three tables. Until
  then the site works, without history, sales counts, checked costs or case prices.
- The figures fill in as the sync goes round the catalog, about twice a day.
- `DEPTH_CHECKS_PER_RUN` (2 by default) sets how many listings are read per run.
- The hourly price refresh now also reads the new tables, so expect it to use a bit
  more than twice the database traffic: an estimated 1.1 GB a month instead of 0.5 GB.
