// Groups (threat model T16): the members are the ids in the attribute `entity_id`, and nothing
// else. A hostile or huge house must not freeze a cheap tablet, so every walk has a cap.

import { isEntityId } from "../home/text.ts";
import type { Entity } from "../home/types.ts";
import type { HomeModel, Item } from "./types.ts";

/** The most members one group lists, and the most items one expansion gives. */
export const MAX_GROUP_MEMBERS = 1000;

/** How many groups inside groups an expansion follows. */
export const MAX_GROUP_DEPTH = 10;

/**
 * The members of a group: the entries of the attribute `entity_id` that are ids, without doubles
 * and without the entity itself, at most MAX_GROUP_MEMBERS. Anything that is not a list gives none.
 */
export function membersOf(entity: Entity): readonly string[] {
  const list = entity.state?.attributes.get("entity_id");
  if (!Array.isArray(list)) return [];
  const members = new Set<string>();
  // Looks at the first MAX_GROUP_MEMBERS entries only: a list of a million junk entries costs nothing.
  const limit = Math.min(list.length, MAX_GROUP_MEMBERS);
  for (let i = 0; i < limit; i += 1) {
    const id: unknown = list[i];
    if (isEntityId(id) && id !== entity.id) members.add(id);
  }
  return Array.from(members);
}

/**
 * The items below a group, groups inside groups included, nearest first. Each item once, never the
 * group itself, at most MAX_GROUP_MEMBERS items and MAX_GROUP_DEPTH levels deep. A cycle ends where
 * it comes back. A member that is not in the model is left out.
 */
export function expandGroup(model: HomeModel, id: string): readonly Item[] {
  const start = model.items.get(id);
  if (start === undefined) return [];
  const seen = new Set<string>([id]);
  const found: Item[] = [];
  let level: readonly Item[] = [start];
  for (let depth = 0; depth < MAX_GROUP_DEPTH && level.length > 0; depth += 1) {
    const next: Item[] = [];
    for (const group of level) {
      for (const memberId of group.members) {
        if (found.length >= MAX_GROUP_MEMBERS) return found;
        if (seen.has(memberId)) continue;
        seen.add(memberId);
        const member = model.items.get(memberId);
        if (member === undefined) continue;
        found.push(member);
        next.push(member);
      }
    }
    level = next;
  }
  return found;
}

/**
 * The attributes with which a lamp bridge marks a light that is a group of its lamps (read from
 * home-assistant/core, hardening 1.10): Hue `is_hue_group: true` (components/hue, group light),
 * deCONZ `is_deconz_group: true` (components/deconz/light.py; `false` on a single lamp). ZHA and
 * the generic light platform set no attribute on a group, so a ZHA group cannot be told apart.
 * Only a boolean `true` counts, and only attributes, never a name (threat model T02).
 */
export const BRIDGE_GROUP_ATTRIBUTES: readonly string[] = ["is_hue_group", "is_deconz_group"];

/** Whether a light is a group of a lamp bridge: the same lamps again, not a lamp of its own. */
export function isBridgeGroup(entity: Entity): boolean {
  const attributes = entity.state?.attributes;
  if (attributes === undefined) return false;
  return BRIDGE_GROUP_ATTRIBUTES.some((key) => attributes.get(key) === true);
}

/**
 * The lights of a list that count as lamps: every light and light group, but a bridge group only
 * when there is no other light (then it stands in for the lamps that the person hid). Each light
 * once. This is the one list for the counts ("2 of 5 on") and for the calls of a room.
 */
export function countedLights(items: readonly Item[]): readonly Item[] {
  const lights = items.filter((item) => item.kind === "light" || item.kind === "light_group");
  const lamps = lights.filter((item) => !isBridgeGroup(item.entity));
  return Array.from(new Set(lamps.length > 0 ? lamps : lights));
}
