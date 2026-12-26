// How a contract is named where there is only room for one line.

import { pluralize } from '../format';
import type { TradeupLeaderboardEntry } from './types';

// The skin with the most copies, and how many copies of other skins join it.
export function contractName({ inputs, num_inputs: size }: TradeupLeaderboardEntry): { quantity: number; name: string; rest: string | null } {
  const [main, ...others] = inputs;
  return {
    quantity: main.quantity,
    name: main.skin_name,
    rest: others.length > 0 ? pluralize(size - main.quantity, 'other skin') : null,
  };
}

// The wear of a single skin; for a mix, how many collections it draws from.
export function contractMakeup({ inputs, collections, contract_type: type }: TradeupLeaderboardEntry): string {
  if (inputs.length === 1) return `${inputs[0].is_souvenir ? 'Souvenir ' : ''}${inputs[0].wear_name}`;
  return `Mix from ${pluralize(collections.length, type === 'gold' ? 'case' : 'collection')}`;
}
