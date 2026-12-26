// A contract as text short enough for a link. Safe to import from the browser.
//
//   ?c=<skin>.<wear>.<copies>[.<float digits>]~...&st=1
//   ?c=91a429af4a60.ft.7~0c2f61ab9d10.mw.2~0c2f61ab9d10.mw.1.0812
//
// Skin ids lose their "skin-" prefix, a souvenir's wear starts with "s", and
// ".0812" is the float 0.0812. Copies with a float set have their own part.

import type { TradeupLeaderboardEntry } from './types';

export const CONTRACT_MAX = 10;

export interface BuildLine {
  skinId: string;
  wear: string;
  souvenir: boolean;
  quantity: number;
  // Exact float, or null for any float of this wear.
  float: number | null;
}

export interface Build {
  statTrak: boolean;
  lines: BuildLine[];
}

const WEAR_CODES: Record<string, string> = {
  fn: 'Factory New',
  mw: 'Minimal Wear',
  ft: 'Field-Tested',
  ww: 'Well-Worn',
  bs: 'Battle-Scarred',
};
const CODE_BY_WEAR = Object.fromEntries(Object.entries(WEAR_CODES).map(([code, wear]) => [wear, code]));

export function encodeBuild({ statTrak, lines }: Build): string {
  const c = lines
    .map(({ skinId, wear, souvenir, quantity, float }) => {
      const parts = [skinId.replace(/^skin-/, ''), `${souvenir ? 's' : ''}${CODE_BY_WEAR[wear]}`, String(quantity)];
      // A float is below 1, so the digits after the point say it all. 1 itself
      // is the edge of the range and is written as just under it.
      if (float != null) parts.push(Math.min(float, 0.99999999).toFixed(8).slice(2).replace(/0+$/, '') || '0');
      return parts.join('.');
    })
    .join('~');
  return `${c ? `c=${c}` : ''}${statTrak ? `${c ? '&' : ''}st=1` : ''}`;
}

export function buildHref(build: Build): string {
  const query = encodeBuild(build);
  return `/tradeups/build${query ? `?${query}` : ''}`;
}

// Opens a leaderboard contract in the builder. One that depends on floats comes
// with floats that work.
export function contractHref({ inputs, any_float: anyFloat }: Pick<TradeupLeaderboardEntry, 'inputs' | 'any_float'>): string {
  return buildHref({
    statTrak: false,
    lines: inputs.map((input) => {
      const [low, high] = input.required_float_range;
      return {
        skinId: input.skin_id,
        wear: input.wear_name,
        souvenir: input.is_souvenir,
        quantity: input.quantity,
        float: anyFloat ? null : Math.round(((low + high) / 2) * 1e5) / 1e5,
      };
    }),
  });
}

// Anything unreadable is dropped, so an edited or cut-off link still opens.
export function decodeBuild(params: { c?: string | null; st?: string | null }): Build {
  const lines: BuildLine[] = [];
  let room = CONTRACT_MAX;
  for (const part of (params.c ?? '').split('~')) {
    const match = /^([\w-]{1,64})\.(s?)(fn|mw|ft|ww|bs)\.(\d{1,2})(?:\.(\d{1,12}))?$/.exec(part);
    if (!match) continue;
    const quantity = Math.min(Number(match[4]), room);
    if (quantity < 1) continue;
    room -= quantity;
    lines.push({
      skinId: `skin-${match[1]}`,
      wear: WEAR_CODES[match[3]],
      souvenir: match[2] === 's',
      quantity,
      float: match[5] ? Number(`0.${match[5]}`) : null,
    });
  }
  return { statTrak: params.st === '1', lines };
}
