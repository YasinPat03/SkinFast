# SkinFast design guide

Read this before you add or change a page, a component or any text people see.
It describes how the site works today. For why the product works the way it does,
see [docs/product.md](docs/product.md).

If this file and the code disagree, follow the code and fix this file.

## What the design is for

People come to answer one question before spending money: "what do I end up with?"
Every screen should answer it quickly, show how the answer was reached, and say so
when it isn't sure. When two choices look equally good, pick the one that makes the
figure easier to trust.

The look is a dark, quiet panel over a moving purple dither. The background, the
pixel type and the dither texture carry the personality. Everything on the panel
stays calm so the numbers can be read.

## Rules that always apply

1. Content sits on `.panel`. Don't invent another card style, and don't put a panel inside a panel.
2. Spacing uses the named tokens only (`p-panel`, `gap-related`). `p-4` or `gap-2` fails `tests/spacing.test.ts`.
3. The pixel font is for names and headings. Numbers people compare are Geist Sans with `tabular-nums`.
4. Green means gain, a price rising or below usual, or the outcome someone wants. Red means loss, a price falling, or an error. Nothing else is green or red.
5. Money on a page is `<Price cents={…} />`, which shows it in the visitor's currency. Percentages and counts go through `src/lib/format.ts`. Never format them by hand.
6. Every figure has a label at every screen size. Column headings are hidden on phones, so the label moves into the row.
7. Never show a gain, a loss or a chance that rests on a missing number. Say what is missing instead.
8. Colour is never the only signal. Pair it with a sign, a word or a texture.
9. Anything you can tap is at least 44px tall (`min-h-11` or `h-11`). If it has to look smaller, widen the tap area, like Reset in `ExploreFilters`.
10. Loading placeholders are as tall as what replaces them.

## Start with what exists

Look here before building anything new.

| Need | Use |
| --- | --- |
| Grid of skins | `TileGrid` and `SkinTile` in `src/components/SkinTile.tsx` |
| Item picture | `SkinImage`, which asks Steam for the size you give it. Never `next/image`, whose optimizer is billed per picture |
| Link to a skin or a weapon | `skinHref(name)` in `src/lib/slug.ts`, `weaponHref(name)` in `src/lib/explore.ts`. Never an id |
| Title, description and link preview | `pageMetadata` in `src/lib/page-metadata.ts` |
| Row that opens, in a long list | `OpenDetails`, which draws what is inside when it is opened |
| Guide | `GuidePage`, `GuideSection` and `GuideTable`, listed in `src/lib/guides.ts` |
| Glow behind one featured item | `DitherGlow`, coloured with `rarityColor()` |
| Chances of each outcome | `OutcomeStrip` |
| Float range of a skin | `WearScale` |
| One choice out of a few, all visible | `SegmentedControl` and `Segment` in `src/components/ui/toggle-group.tsx` |
| On/off setting | `SwitchField` in `src/components/ui/switch.tsx` |
| Amount of money | `Price` in `src/components/Price.tsx`, with `signed` for gains and losses |
| Money inside a label or other plain text | `useCurrency()` and `formatPrice(cents, currency)` |
| Lowest and highest price | `AmountRange` and `amountProblem` |
| A reason to doubt a figure | `Notice`, or `DataStatusNotice` for old market data |
| Page that is only a message | `StateScreen` |
| Loading placeholder | `Skeleton` in `src/components/ui/skeleton.tsx` |
| Rarity colours, short wear names, wear order | `src/lib/skin-display.ts` |
| Main button, other button, inline link | `.primary-action`, `.secondary-action`, `.text-action` |
| Text box or dropdown | `.field` |
| Small status label | `.tag` |

The classes live in `src/app/globals.css`.

Two traps:

- `src/components/ui/button.tsx` is an unused shadcn leftover in the wrong style. Use the action classes.
- `components.json` names lucide as the icon library, but it isn't installed. Use Keyline (see Icons).

If something is missing, build it from these parts first. Next, adapt a Radix or shadcn
component to the tokens and classes here. Don't leave a library's default look in place.

## Page layout

A page is one centred panel, at most `max-w-6xl` wide. The heading, a sentence of
explanation and any filters come first. A hairline separates them from the results.

```tsx
import type { Metadata } from 'next';
import { pageMetadata } from '@/lib/page-metadata';

export const metadata: Metadata = pageMetadata({
  title: 'CS2 Thing',
  description: 'What someone can find out here, in one sentence.',
  path: '/thing',
});

export default function ThingPage() {
  return (
    <div className="flex flex-1 flex-col items-center p-page">
      <div className="panel w-full max-w-6xl overflow-clip">
        <div className="space-y-section p-panel">
          <div className="space-y-related">
            <h1 className="font-pixel text-pixel-1 text-white">Thing</h1>
            <p className="max-w-prose text-base text-pretty text-zinc-300">What this ranks or shows, and what is counted.</p>
          </div>
          {/* Filters, then any Notice */}
        </div>
        <div className="border-t border-white/10">{/* Results */}</div>
      </div>
    </div>
  );
}
```

- **Several independent parts:** give each its own panel, with `gap-section` on the outer element.
- **A page about one item:** use two columns from `lg`. What it is goes on the left (glow, picture, name). What it's worth goes on the right, behind a `lg:border-l` that becomes `max-lg:border-t`. Copy `src/app/cases/[slug]/page.tsx`.
- **The home page:** from `lg`, the search and the three lists fit in the window without scrolling. Shorter windows show fewer rows (`lg-medium` and `lg-short` in `globals.css`), so keep each row to two lines.
- **Method and small print:** put them in a closed `details` at the bottom of the panel, like "How these figures are worked out" on `src/app/tradeups/page.tsx`.
- **Dividers:** use hairlines (`border-white/10`, `divide-white/10`), not boxes or shadows.
- **Navigation:** a new top-level page goes in `LINKS` in `src/components/SiteHeader.tsx` and in `src/app/sitemap.ts`. Check that the header still fits at 1024px.

### Being found

- Every page goes through `pageMetadata`, with a `path` that is its one address. If two addresses show the same thing, both give the same `path`.
- Titles name what people search for, with "CS2" in them, and stay under about 60 characters including " | SkinFast".
- Every page is linked from another page. The sitemap alone isn't enough.
- A page that may not exist calls `notFound()` before anything is sent. A `loading.tsx` next to it would turn its 404 into a 200.
- Changing an address needs a permanent redirect from the old one.

### Phones

Design the phone layout on purpose. Don't just let the desktop one shrink.

- `sm` (640px) adds columns and space. `lg` (1024px) turns stacked rows into column tables.
- List rows use a grid class like `.contract-row` or `.case-row`: name and main figure on the first line, bar and second figure on the next.
- A row that lists several skins, like a mix, gives the names the full width and puts the figures on the lines below.
- Show the two or three filters people reach for and put the rest behind "More filters". Open them if the link already sets one.
- Let names wrap. Don't cut them off with an ellipsis.
- Nothing scrolls sideways at 390px.
- A long picker gets its own scroll box (`max-h-[36rem] overflow-y-auto`), so the page doesn't become endless.

## Spacing

Choose the token by how closely the two things belong together, not by how many pixels you want.

| Gap | Between | Phone | From 640px |
| --- | --- | --- | --- |
| `bound` | Facts of one object: name and rarity | 4 | 4 |
| `related` | Parts that work as a unit: icon and text, label and field | 8 | 8 |
| `sibling` | Separate objects of the same kind | 12 | 12 |
| `group` | Blocks on one topic: heading and content | 16 | 16 |
| `section` | Topics in a panel, or panels on a page | 24 | 32 |
| `region` | Independent parts of a page | 32 | 40 |

| Inset | Inside | Phone | From 640px |
| --- | --- | --- | --- |
| `page` | The page edge | 16 | 32 |
| `panel` | A panel | 16 | 24 |
| `card` | A tile | 12 | 16 |
| `item`, `item-y` | A row or cell, sideways and up/down | 12, 8 | 12, 8 |
| `control` | The sides of a button | 12 | 16 |
| `tag`, `menu` | A small label; around selectable rows | 8, 4 | 8, 4 |

Things inside a surface are never further apart than the surface is from its neighbours.
Numeric utilities are fine for sizes (`h-11`, `w-20`, `size-5`), but not for distances.
Half steps such as `h-2.5` fail the test too.

## Type

- **Pixel font:** `font-pixel` with `text-pixel-1` to `text-pixel-4` only. Other sizes blur its pixels. It has one weight, so never make it bold.
  - `text-pixel-1`: page titles and panel headings.
  - `text-pixel-2`: the name on an item page, from `sm` up. Phones use `text-pixel-1`.
  - `text-pixel-3` and `text-pixel-4`: the home page wordmark only.
- **Geist Sans:** everything else.
  - `text-base`: explanations, names in rows and main figures.
  - `text-sm`: labels, details and secondary figures.
  - `text-xl font-semibold`: a headline figure under its label.
  - `text-xs`: chart axes, scales and tags only.
- Headings inside a panel section are `text-base font-medium text-white`.
- Put `tabular-nums` on any list or table with figures, and right-align figures in columns.
- Limit paragraphs to `max-w-prose` with `text-pretty`. Use `text-balance` for headings and centred text.
- Use sentence case. No all-caps labels, and no small label above a heading.

## Colour

| Role | Class |
| --- | --- |
| Main figures, names, headings | `text-white` |
| Explanations and labels | `text-zinc-300` |
| Details and column headings | `text-zinc-400`, the darkest grey allowed for text |
| Accent: links, focus, selection, neutral bars and lines | `violet-300` |
| Gain, rise or good outcome | `text-green-400`, `bg-green-400` |
| Loss or fall | `text-red-400` |
| Error message | `text-red-300`, with `aria-invalid` on the field |
| Doubt about a figure | `text-amber-200` |
| Souvenir | `text-yellow-300` |

- The site is dark only. Don't add a light theme or a second accent.
- Rarity uses Valve's colours: a small square with `rarityColor()`, or text with `rarityTextColor()`. The raw colours are too dark for text.
- A share that is neither gain nor loss, such as money back from a case, gets a violet bar.
- Solid fill means "the part you want". `.dither-fill` means "the rest". This keeps bars readable without colour.

## Figures

- **Lead with the answer.** The figure someone acts on is the bright one: "13% below" first, with the price as the note under it.
- **After fees, always.** Anything about selling is what the person keeps. Say so once on the page.
- **Signs:** use `<Price signed>` and `formatSignedPercent` for changes. They use a true minus sign.
- **Currency:** everything is stored, calculated and put in addresses in US dollars. Only `Price` and `AmountRange` convert. The visitor's country picks the currency until they pick one in the header, and US dollars are for everyone we can't place. Page titles, descriptions and structured data stay in dollars, because they are the same for everyone.
- **Long amounts:** "₫259,720,000" is a normal price in some currencies. Give columns of money a `min-w`, not a `w`, and check a page in Vietnamese dong.
- **Chances:** `formatChance`. Shares that can pass 100%: `formatShare`. Rare odds read better as "1 in 391".
- **Missing values:** a dash in a table, words elsewhere ("None listed", "No sales yet"). Never $0 without saying why.
- **Estimates:** put "estimate" or "Est." right beside the figure, not in a footnote.
- **Unknown cost:** show what can be known and explain the gap: "There aren’t enough copies for sale to know the cost, so we can’t say what you’d gain or lose." No green, no chance of profit.
- **Bars in a list:** give the text on either side a fixed width, so every bar has the same length and can be compared.
- **Wears:** always Factory New to Battle-Scarred, using `WEAR_ORDER`.

### Charts

Follow `src/components/PriceHistory.tsx`: one violet line, hairline grid, few ticks, and
the current point shown on hover, touch and arrow keys. Offer the same data as a table
underneath. State the main facts in words above the chart.

## Filters and forms

- Filters apply on their own. There is no "Apply" button. Typing waits 400ms; menus and leaving a field apply at once.
- The address holds the state, so every view can be shared, reloaded and reached with Back. Use `router.replace(url, { scroll: false })`.
- While results update, keep the old ones visible at half opacity and show a small spinner.
- Put Reset at the top right of the form, only when something is set.
- Every field has a visible label. A placeholder is an example, never the label.
- Show errors in words next to the field with `role="alert"`, say how to fix them, and leave the results as they were.
- Ignore unknown values in an address instead of failing.
- Copy `src/components/ExploreFilters.tsx`.

## States

Design all of these before calling a page finished.

| State | What to show |
| --- | --- |
| Loading | `Skeleton` blocks in the shape and height of the result, in a `role="status"` with a spoken label. The footer must not move |
| Updating | The old result, dimmed |
| No results | A Trazo sticker, one sentence on what to change, and one button that gets people out |
| Not known yet | What is missing and when it will arrive |
| Doubtful data | `Notice` above the figures it affects |
| Failed | What failed and a button to try again. If one part of a page fails, the rest still works |
| Not found or crashed | `StateScreen` |

## Icons and stickers

- Icons are Keyline, sharp style, imported one at a time: `import { Search } from '@keyline-icons/react/sharp/icons/search'`.
- Usual sizes are `size-4` or `size-5`. An icon needs a text label beside it, or an `aria-label` on its button.
- Don't use icons as decoration next to headings.
- Stickers come from `trazo-stickers`. They appear only where someone hits a dead end: nothing found, not found, crashed. One per screen, about 96px.
- No emoji in the interface.

## Motion and texture

- The moving background is already in `src/app/layout.tsx`. Don't add a second one or cover it with a full-width block.
- `DitherGlow` belongs behind one featured item on its own page, never in lists or tiles.
- Other motion answers an action: a chevron turning, a button pressing in. Keep it around 150ms.
- No entrance animations on sections, and no cards that lift on hover. Rows and tiles get `hover:bg-white/5`, and names underline.
- Everything respects reduced motion: `motion-safe:`, `motion-reduce:` or `useReducedMotion()`. Canvas effects stay visible but still.
- Nothing opens by itself. Search suggestions appear only after a click, a key press or typing.

## Words

- Write to one person in plain, short sentences: "Opening one costs $22.80 and gives you $4.25 back on average."
- Say what happens to their money, including when it's bad: "Every case loses you money on average."
- Buttons say what they do: "Show all skins", "Copy link", "Load it again". Never "Submit" or "Click here".
- Errors say what happened and what to do next. No "Oops", no apology, no error codes on their own.
- Don't hype. Avoid "best ever", "amazing" and exclamation marks.
- Use the same word everywhere:
  - "trade up", two words without a hyphen because that is what people search for, and "contract" for one specific set of inputs. Addresses and code keep `tradeups`
  - "usual price" for the middle of recent sales
  - "you keep" for money after fees, "come out ahead" for making a profit
  - "mix" for a contract made of different skins, "mix from 3 collections" for where they come from
  - "wear", "float", "StatTrak", "Souvenir"
- Use curly apostrophes (’) in visible text, and `$1,234.56` for money. Other currencies keep that order: `€1,234.56`.

## Accessibility

- Every control works by keyboard. Focus is a visible violet outline; don't remove it. In full-width rows, use `focus-visible:-outline-offset-2` so it isn't clipped.
- One `h1` per page, then `h2`. Use real lists, tables, `dl`, `details`, links and buttons.
- When column headings are `aria-hidden`, give each figure an `sr-only` label in its row.
- A box that scrolls needs `tabIndex={0}`, `role="region"` and an `aria-label`.
- Pictures beside a written name have an empty `alt`. The one exception is the main picture on a page about that item, which names it so image search can find it.
- Bars and scales are `role="img"` with a full sentence, or hidden when the number is already in text.

## Speed and cost

- Render on the server. Add `'use client'` only to the part that needs it.
- Slow parts go in `Suspense` with a placeholder of the right height, so the main content appears at once.
- Links in long lists have `prefetch={false}`.
- Pass `eager` to `SkinImage` for the first row or two only, and `main` for the one large picture on an item's page.

## Before you call it done

1. `npm test`, `npm run lint` and `npm run build` pass.
2. Look at it at 390px, 1024px and 1440px. Nothing scrolls sideways, overlaps or gets cut off.
3. Try the longest names, the largest prices, one result, no results and missing prices.
4. Reload with a slow connection. The footer and the content don't jump.
5. Go through it with only the keyboard, then with reduced motion on.
6. Compare it side by side with `/skins` and `/tradeups`. It should look like the same person made it.

Use a local Postgres for all of this, never the production database.

## Best examples to copy

| Building | Look at |
| --- | --- |
| Filterable grid | `src/app/skins/page.tsx` and `src/components/ExploreFilters.tsx` |
| Ranked list with rows that open | `src/app/tradeups/page.tsx` |
| Ranked list that links to pages | `src/app/cases/page.tsx` |
| Page about one item | `src/app/skin/[slug]/page.tsx` |
| Interactive tool | `src/components/ContractBuilder.tsx` |
| Short lists on a summary page | `src/components/MarketToday.tsx` |
