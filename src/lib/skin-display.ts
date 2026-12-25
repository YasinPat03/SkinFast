// How the game itself names and colours things. Colours are Valve's rarity colours.

import { VANILLA_WEAR, WEAR_NAMES } from './tradeup/float';

const RARITY_COLORS: Record<string, string> = {
  rarity_common_weapon: '#b0c3d9',
  rarity_uncommon_weapon: '#5e98d9',
  rarity_rare_weapon: '#4b69ff',
  rarity_mythical_weapon: '#8847ff',
  rarity_legendary_weapon: '#d32ce6',
  rarity_ancient_weapon: '#eb4b4b',
  rarity_ancient: '#eb4b4b',
  rarity_contraband: '#e4ae39',
  rarity_contraband_weapon: '#e4ae39',
};

export function rarityColor(rarityId: string): string {
  return RARITY_COLORS[rarityId] ?? '#888888';
}

// The raw colours are too dark for text on the near-black panels.
export function rarityTextColor(rarityId: string): string {
  return `color-mix(in oklab, ${rarityColor(rarityId)}, white 35%)`;
}

const SHORT_WEARS: Record<string, string> = {
  'Factory New': 'FN',
  'Minimal Wear': 'MW',
  'Field-Tested': 'FT',
  'Well-Worn': 'WW',
  'Battle-Scarred': 'BS',
};

// Best to worst.
export const WEAR_ORDER: string[] = [...WEAR_NAMES, VANILLA_WEAR];

export function shortWear(name: string): string {
  return SHORT_WEARS[name] ?? name;
}

// "AK-47 | Redline" -> ["AK-47", "Redline"]; vanilla knives have no finish.
export function splitSkinName(name: string): [weapon: string | null, finish: string] {
  const separator = name.indexOf(' | ');
  return separator < 0 ? [null, name] : [name.slice(0, separator), name.slice(separator + 3)];
}
