import type { Entity } from "./types.ts";

/** A `DeliberateIntent` older than this is refused. */
export const DELIBERATE_MAX_AGE_MS = 15_000;

const DELIBERATE_COVER_CLASSES = ["garage", "gate", "door"];
const MAX_GROUP_DEPTH = 3;

/**
 * True when the action needs a deliberate step: any service of a lock or an
 * alarm panel, and any service of a garage door, gate or door (cover with that
 * device class). A group needs it when one of its members does. A history or
 * info tap never makes such a call.
 *
 * The one rule, shared by every source and by the cards, so that they cannot
 * disagree.
 */
export function requiresDeliberateAction(
  entity: Entity,
  lookup: (id: string) => Entity | undefined,
  seen: ReadonlySet<string> = new Set(),
  depth = 0,
): boolean {
  if (entity.domain === "lock" || entity.domain === "alarm_control_panel") {
    return true;
  }
  const attributes = entity.state?.attributes;
  if (
    entity.domain === "cover" &&
    DELIBERATE_COVER_CLASSES.includes(String(attributes?.get("device_class")))
  ) {
    return true;
  }
  const members = attributes?.get("entity_id");
  if (!Array.isArray(members) || depth >= MAX_GROUP_DEPTH) return false;
  const nextSeen = new Set(seen).add(entity.id);
  return members.some((id) => {
    if (typeof id !== "string" || nextSeen.has(id)) return false;
    const member = lookup(id);
    return member !== undefined && requiresDeliberateAction(member, lookup, nextSeen, depth + 1);
  });
}
