// The skins that go into and come out of contracts, packed for the browser. A knife
// sits in many cases with the same skins, so each skin is sent once and the cases
// refer to it.

import type { TradeupEligibility } from './types';

export interface PoolSummary {
  id: string;
  name: string;
  inputs: string[];
  unlistedInputs: number;
  outputs: { id: string; note?: string }[];
}

export interface PackedPools {
  skins: Record<string, { name: string; image: string | null; phases?: true }>;
  pools: PoolSummary[];
}

export function packPools(skinId: string, collections: NonNullable<TradeupEligibility['collections']>): PackedPools {
  const skins: PackedPools['skins'] = {};
  const pools = collections.map((collection): PoolSummary => {
    for (const input of collection.input_skins) skins[input.id] = { name: input.name, image: input.image_url };
    for (const output of collection.output_skins) {
      skins[output.id] = { name: output.name, image: output.image_url, ...(output.alias_ids.length > 1 && { phases: true as const }) };
    }
    return {
      id: collection.id,
      name: collection.name,
      inputs: collection.input_skins.map((input) => input.id),
      unlistedInputs: collection.unlisted_input_count,
      outputs: collection.output_skins.map((output) => {
        const note = output.id === skinId || output.alias_ids.includes(skinId) ? 'This skin' : output.has_active_listing ? undefined : 'None listed';
        return { id: output.id, ...(note && { note }) };
      }),
    };
  });
  return { skins, pools };
}
