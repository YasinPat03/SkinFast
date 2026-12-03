// Persists the `skinName -> Steam bucket group id (G...)` map in `scrape_state`.
// Requesting `/market/listings/730/<groupId>` directly skips the 302 redirect
// (halving HTTP requests) and still works when individual wears sell out.

import { getJsonState, setState } from './state';

export const GROUP_IDS_STATE_KEY = 'steam:group_ids';

export type GroupIdMap = Record<string, string>;

export async function loadGroupIds(): Promise<GroupIdMap> {
  const stored = await getJsonState<GroupIdMap>(GROUP_IDS_STATE_KEY);
  return stored && typeof stored === 'object' ? { ...stored } : {};
}

export async function saveGroupIds(map: GroupIdMap): Promise<void> {
  await setState(GROUP_IDS_STATE_KEY, JSON.stringify(map));
}

export async function setGroupId(skinName: string, groupId: string): Promise<void> {
  const map = await loadGroupIds();
  if (map[skinName] === groupId) return;
  map[skinName] = groupId;
  await saveGroupIds(map);
}
