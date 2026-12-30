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
 * The lamps below a light group, groups inside it included. Null when that cannot be said: no lamp of
 * the group is known, or it lists more than MAX_GROUP_MEMBERS ids in all, so a hostile house costs no
 * more than that. An id that is not in the model (a lamp that is disabled or gone) is no lamp:
 * nothing can switch it. A circle ends where it comes back.
 */
function lampsBelow(model: HomeModel, group: Item): readonly Item[] | null {
  const seen = new Set([group.id]);
  const lamps: Item[] = [];
  const open: Item[] = [group];
  let looked = 0;
  for (let next = open.pop(); next !== undefined; next = open.pop())
    for (const id of next.members) {
      looked += 1;
      if (looked > MAX_GROUP_MEMBERS) return null;
      if (seen.has(id)) continue;
      seen.add(id);
      const member = model.items.get(id);
      if (member !== undefined) (member.members.length > 0 ? open : lamps).push(member);
    }
  return lamps.length === 0 ? null : lamps;
}

/**
 * The lights of a list that count as lamps, each once (decision 0027). This is the one list for the
 * counts ("2 of 5 on") and for the calls of a room.
 * - A light group is left out only when every lamp below it counts already. One lamp that is hidden
 *   or in another room keeps the group, which then stands in for it: no lamp may drop out.
 * - The smallest group goes first, so of two groups over the same hidden lamps one stands in.
 * - A bridge group counts only when there is no other light: its lamps cannot always be read.
 */
export function countedLights(items: readonly Item[], model: HomeModel): readonly Item[] {
  const lights = Array.from(
    new Set(items.filter((item) => item.kind === "light" || item.kind === "light_group")),
  );
  const own = lights.filter((item) => !isBridgeGroup(item.entity));
  const lamps = own.length > 0 ? own : lights;
  const counted = new Set(lamps.filter((item) => item.members.length === 0));
  const covered = new Set(counted);
  const groups = lamps
    .filter((item) => !counted.has(item))
    .map((group, at) => ({ group, at, below: lampsBelow(model, group) }));
  // Array.prototype.sort is not stable before Chrome 70, so the index breaks every tie.
  groups.sort((a, b) => (a.below?.length ?? 0) - (b.below?.length ?? 0) || a.at - b.at);
  for (const { group, below } of groups) {
    if (below?.every((lamp) => covered.has(lamp))) continue;
    counted.add(group);
    for (const lamp of below ?? []) covered.add(lamp);
  }
  return lamps.filter((item) => counted.has(item));
}
