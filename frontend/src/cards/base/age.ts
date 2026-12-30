// How long ago an item changed (contract 1.4 to 1.7, section 2). One rule, here: which kinds say it
// always (a door, a window, a garage door, a gate, motion, a lock), which only when the last change
// is older than a day (an alarm panel, a detector, a temperature, a humidity) and which never (the
// rest; the history pop-up gives it). It says when, never that all is well (threat T15). A device
// that does not report always says how long it has been silent, as a lower bound.
import { html, nothing, type TemplateResult } from "lit";
import type { ItemKind } from "../../data/kinds.ts";
import type { Item } from "../../data/types.ts";
import type { HomeSnapshot } from "../../home/types.ts";
import { formatMoment, formatRelative, formatSpan } from "../../i18n/format-relative.ts";
import { messagesFor } from "../../i18n/index.ts";

/** Older than this, a kind of the rule "old" shows its age, unless the safety settings say another time. */
export const OLD_AFTER_MS = 24 * 60 * 60 * 1000;

/** The time that the safety settings say (contract 2.5b). */
export const oldAfter = (home: HomeSnapshot | undefined): number =>
  (home?.settings?.safety?.oldAfterHours ?? 24) * 60 * 60 * 1000;

export type AgeRule = "always" | "old" | "never";

/** A sensor or a cover of these kinds, motion and a lock: "last changed" is what the person asks. */
const ALWAYS: readonly ItemKind[] = ["door", "window", "garage_door", "gate", "motion", "lock"];

/** What can sit for a long time without being a fault, and what a person should look at then. */
const WHEN_OLD: readonly ItemKind[] = [
  "alarm_panel",
  "smoke",
  "co",
  "gas",
  "heat",
  "water_leak",
  "temperature",
  "humidity",
];

/** The rule for an item, by its kind alone. */
export function ageRule(item: Item): AgeRule {
  if (ALWAYS.includes(item.kind)) return "always";
  return WHEN_OLD.includes(item.kind) ? "old" : "never";
}

/** The time of the last change, or null when there is no state or the time is not a time. */
export function changedAt(item: Item): number | null {
  const at = item.entity.state?.lastChanged;
  return typeof at === "number" && Number.isFinite(at) ? at : null;
}

/**
 * True when the item has a state that changed more than `after` before `now`. Without a known
 * time of Home Assistant (`now` is null) nothing says it is recent, so it counts as old: the age is
 * shown rather than hidden.
 */
export function isOld(item: Item, now: number | null, after: number = OLD_AFTER_MS): boolean {
  const at = changedAt(item);
  if (at === null) return false;
  return now === null || !Number.isFinite(now) || now - at > after;
}

/**
 * The sentence of the age, or null when there is none to say. A device that does not report says
 * "No report for at least 3 hours": Home Assistant sets the time when the state became unavailable
 * and sets it again when it restarts itself, so only a lower bound is true. Without a time, or
 * under a minute, nothing: a time is never invented. Otherwise `rule` decides ("last changed").
 * `now` is the time of Home Assistant (`source.serverNow()`). When it is not known (null) there is
 * no relative age and none is made up: the time of the change itself is said, "Last changed 29 Dec,
 * 09:12", which needs no clock, and a kind that shows its age only when old counts as old.
 */
export function ageText(
  item: Item,
  now: number | null,
  language: string,
  rule: AgeRule = ageRule(item),
  after: number = OLD_AFTER_MS,
): string | null {
  const at = changedAt(item);
  if (at === null) return null;
  const t = messagesFor(language).cards.common;
  const known = now !== null && Number.isFinite(now);
  // Not used yet is not a lack of reports: no span is counted.
  if (item.report === "unused") return null;
  if (item.report !== "live") {
    if (!known) return t.noReportSince(formatMoment(language, at, now));
    const span = formatSpan(language, now - at);
    return span === null ? null : t.noReport(span);
  }
  if (rule === "never" || (rule === "old" && !isOld(item, now, after))) return null;
  // The two clocks can differ by a second: a change is never said to be in the future.
  return t.lastChanged(
    known ? formatRelative(language, Math.min(at, now), now) : formatMoment(language, at, now),
  );
}

/** The sentence of `ageText` in an element of its own, or nothing. Plain text. */
export function renderAge(
  item: Item,
  now: number | null,
  language: string,
  rule: AgeRule = ageRule(item),
): TemplateResult | typeof nothing {
  const text = ageText(item, now, language, rule);
  return text === null ? nothing : html`<span class="sb-age">${text}</span>`;
}
