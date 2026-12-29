// How long ago an item changed (contract 1.4 to 1.7, section 2). A safety kind says it once the
// last change is older than a day. It says when, never that all is well: a sensor that has not
// changed for days is not proof of a fault, and not proof of anything else either (threat T15).
import { html, nothing, type TemplateResult } from "lit";
import { type ItemKind, SAFETY_KINDS } from "../../data/kinds.ts";
import type { Item } from "../../data/types.ts";
import { formatRelative } from "../../i18n/format-relative.ts";
import { messagesFor } from "../../i18n/index.ts";

/** One constant for the whole product: older than this, a safety kind shows its age. */
export const OLD_AFTER_MS = 24 * 60 * 60 * 1000;

/** A door, a window, a garage door and a gate that is a sensor: "last changed" is what the person asks. */
const SENSORS_WITH_AGE: readonly ItemKind[] = ["door", "window", "garage_door", "gate"];

/** The default of `renderAge`: a safety kind (a lock, an alarm panel, a detector, a cover) says it once old. */
function defaultWhen(item: Item): "old" | "always" {
  if (item.entity.domain === "binary_sensor" && SENSORS_WITH_AGE.includes(item.kind)) {
    return "always";
  }
  return SAFETY_KINDS.includes(item.kind) ? "old" : "always";
}

/** The time of the last change, or null when there is no state or the time is not a time. */
export function changedAt(item: Item): number | null {
  const at = item.entity.state?.lastChanged;
  return typeof at === "number" && Number.isFinite(at) ? at : null;
}

/** True when the item has a state that changed more than OLD_AFTER_MS before `now`. */
export function isOld(item: Item, now: number): boolean {
  const at = changedAt(item);
  return at !== null && now - at > OLD_AFTER_MS;
}

/**
 * "Last changed 3 days ago". `when` says if it is always shown (a door sensor, a motion sensor) or
 * only when old (the other safety kinds). Nothing for an item without a time. Plain text in an element of its own.
 */
export function renderAge(
  item: Item,
  now: number,
  language: string,
  when: "old" | "always" = defaultWhen(item),
): TemplateResult | typeof nothing {
  const at = changedAt(item);
  if (at === null || (when === "old" && !isOld(item, now))) return nothing;
  const text = messagesFor(language).cards.common.lastChanged(formatRelative(language, at, now));
  return html`<span class="sb-age">${text}</span>`;
}
