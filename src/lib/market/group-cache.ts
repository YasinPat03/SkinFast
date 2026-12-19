// Persists the `skinName -> Steam bucket group id (G...)` map in `scrape_state`.
// Requesting `/market/listings/730/<groupId>` directly skips the 302 redirect
// (halving HTTP requests) and still works when individual wears sell out.
//
// The map is ~90 KB of JSON (~1,800 skins), so single-key lookups, counts,
// existence checks, and incremental patches run in Postgres JSONB rather than
// transferring the full blob over the wire on every cron tick or status check.

import sql from '../db';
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

export async function countGroupIds(): Promise<number> {
  const rows = await sql<{ count: number }[]>`
    SELECT COUNT(*)::int AS count
    FROM scrape_state, jsonb_object_keys(NULLIF(value, '')::jsonb)
    WHERE key = ${GROUP_IDS_STATE_KEY}
  `;
  return rows[0]?.count ?? 0;
}

export async function hasGroupIds(): Promise<boolean> {
  const rows = await sql<{ has_groups: boolean }[]>`
    SELECT EXISTS (
      SELECT 1
      FROM scrape_state, jsonb_object_keys(NULLIF(value, '')::jsonb)
      WHERE key = ${GROUP_IDS_STATE_KEY}
      LIMIT 1
    ) AS has_groups
  `;
  return rows[0]?.has_groups ?? false;
}

export async function getGroupId(skinName: string): Promise<string | null> {
  const rows = await sql<{ group_id: string | null }[]>`
    SELECT (NULLIF(value, '')::jsonb ->> ${skinName}) AS group_id
    FROM scrape_state
    WHERE key = ${GROUP_IDS_STATE_KEY}
  `;
  return rows[0]?.group_id ?? null;
}

export async function setGroupId(skinName: string, groupId: string): Promise<void> {
  await sql`
    INSERT INTO scrape_state (key, value)
    VALUES (${GROUP_IDS_STATE_KEY}, jsonb_build_object(${skinName}::text, ${groupId}::text)::text)
    ON CONFLICT (key) DO UPDATE SET
      value = jsonb_set(
        COALESCE(NULLIF(scrape_state.value, '')::jsonb, '{}'::jsonb),
        ARRAY[${skinName}::text],
        to_jsonb(${groupId}::text),
        true
      )::text
  `;
}

export async function patchGroupIds(updates: GroupIdMap, removals: string[] = []): Promise<void> {
  const hasUpdates = Object.keys(updates).length > 0;
  const hasRemovals = removals.length > 0;
  if (!hasUpdates && !hasRemovals) return;

  const updatesJson = JSON.stringify(updates);
  await sql`
    INSERT INTO scrape_state (key, value)
    VALUES (${GROUP_IDS_STATE_KEY}, (${updatesJson}::jsonb - ${removals}::text[])::text)
    ON CONFLICT (key) DO UPDATE SET
      value = ((COALESCE(NULLIF(scrape_state.value, '')::jsonb, '{}'::jsonb) || ${updatesJson}::jsonb) - ${removals}::text[])::text
  `;
}
