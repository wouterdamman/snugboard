import { HomeSourceError } from "./errors.ts";
import type { ActionRequest, Entity } from "./types.ts";

/** A `DeliberateIntent` older than this is refused. */
export const DELIBERATE_MAX_AGE_MS = 15_000;

/** The most entities one check looks at. A bigger tree counts as "needs it". */
export const DELIBERATE_MAX_VISITED = 1000;

const DELIBERATE_COVER_CLASSES = ["garage", "gate", "door"];

/**
 * Domains that always need the deliberate step. For a member that is missing
 * from the snapshot we only know the id, so the domains whose class or members
 * we cannot see count too: a cover may be a garage door, a group may hold a lock.
 */
const ALWAYS_DELIBERATE = ["lock", "alarm_control_panel"];
const UNKNOWN_MEANS_DELIBERATE = [...ALWAYS_DELIBERATE, "cover", "group"];

function domainOf(id: string): string {
  return id.split(".")[0] ?? "";
}

/**
 * True when the action needs a deliberate step: any service of a lock or an
 * alarm panel, and any service of a garage door, gate or door (cover with that
 * device class). A group needs it when one of its members does. A history or
 * info tap never makes such a call.
 *
 * The check fails closed. A member that is not in the snapshot is judged by
 * its id (see UNKNOWN_MEANS_DELIBERATE). A tree of more than
 * DELIBERATE_MAX_VISITED entities counts as "needs it". Only a cycle, or a
 * member that is visibly harmless, ends in false.
 *
 * Known limit: a cover without a device class, and any switch, button or
 * script that opens something, look harmless. Nothing in the data tells us.
 *
 * One rule, shared by every source and by the cards, so they cannot disagree.
 */
export function requiresDeliberateAction(
  entity: Entity,
  lookup: (id: string) => Entity | undefined,
): boolean {
  const visited = new Set<string>();
  const stack: Entity[] = [entity];
  while (stack.length > 0) {
    const current = stack.pop() as Entity;
    if (visited.has(current.id)) continue;
    if (visited.size >= DELIBERATE_MAX_VISITED) return true;
    visited.add(current.id);
    if (ALWAYS_DELIBERATE.includes(current.domain)) return true;
    const attributes = current.state?.attributes;
    if (
      current.domain === "cover" &&
      DELIBERATE_COVER_CLASSES.includes(String(attributes?.get("device_class")))
    ) {
      return true;
    }
    const members = attributes?.get("entity_id");
    if (!Array.isArray(members)) continue;
    for (const id of members) {
      if (typeof id !== "string" || visited.has(id)) continue;
      const member = lookup(id);
      if (member !== undefined) stack.push(member);
      else if (UNKNOWN_MEANS_DELIBERATE.includes(domainOf(id))) return true;
    }
  }
  return false;
}

/**
 * Keys that name targets. Home Assistant adds the target of a call to the
 * service data (`service_data.update(target)`, core.py in 2026.12.3), so
 * `entity_id` is overwritten but `area_id`, `device_id`, `floor_id` and
 * `label_id` would add more targets: a blind with `area_id` in its data could
 * open a garage door in that area without the deliberate step.
 */
export const FORBIDDEN_DATA_KEYS = [
  "entity_id",
  "area_id",
  "device_id",
  "floor_id",
  "label_id",
] as const;

export function forbiddenDataKey(data: ActionRequest["data"]): string | null {
  if (data === undefined) return null;
  for (const key of Object.keys(data)) {
    if ((FORBIDDEN_DATA_KEYS as readonly string[]).includes(key)) return key;
  }
  return null;
}

/**
 * The old `group` domain has the services reload, set and remove, and no
 * turn_on or toggle (core, components/group/services.yaml). Cards act on the
 * members, never on a `group.` entity.
 */
export function isUnsupportedActionDomain(entityId: string): boolean {
  return domainOf(entityId) === "group";
}

/**
 * Every source calls this first, before it looks at the connection or sends
 * anything. Throws a `HomeSourceError` with code "invalid".
 */
export function assertActionShape(action: ActionRequest): void {
  const key = forbiddenDataKey(action.data);
  if (key !== null) {
    throw new HomeSourceError("invalid", `action data may not name a target: ${key}`);
  }
  if (isUnsupportedActionDomain(action.entityId)) {
    throw new HomeSourceError("invalid", "the group domain has no actions, act on the members");
  }
}
