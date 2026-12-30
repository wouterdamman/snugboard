// What the Security page and the cards ask about the house besides `security.ts`: apart, because the first
// load has no use for it. Pure, and free of language.
import type { SecurityLineMessages } from "../i18n/messages-pages.ts";
import {
  counts,
  isWatched,
  type SecurityGroup,
  type SecuritySummary,
  securityGroupOf,
  securityLevel,
} from "./security.ts";
import type { HomeModel, Item } from "./types.ts";

export const SECURITY_GROUPS: readonly SecurityGroup[] = [
  "locks",
  "entries",
  "doors",
  "detectors",
  "valves",
];

/**
 * Whether a person relies on the calm state of this item. On old data that state is not known: a lock
 * that was locked an hour ago is a lock we know nothing about (threat T15). It is everything the
 * security page accepts, plus motion and batteries, so the cards and the page cannot disagree.
 */
export function isReliedOn(item: Item): boolean {
  return item.kind === "motion" || item.kind === "battery" || isWatched(item);
}

/** Whether the last known state of the item asks for attention, whatever the age of the data. */
export function warns(item: Item): boolean {
  if (securityGroupOf(item) === null) return false;
  const level = securityLevel(item, true);
  return level === "alarm" || level === "open";
}

/** What the page is about and leaves out, because an administrator said so (contract 2.5b). */
export function leftOut(model: HomeModel): number {
  let count = 0;
  model.items.forEach((item) => {
    if (securityGroupOf(item) !== null && !counts(item)) count += 1;
  });
  return count;
}

/**
 * The line in words: what needs attention first, and never more than is known. Calm is said only
 * for state `calm`. The words come from the caller (`SecurityLineMessages`), so this file stays free of
 * language.
 */
export function securityLine(summary: SecuritySummary, words: SecurityLineMessages): string {
  switch (summary.state) {
    case "loading":
      return words.loading;
    case "none":
      return words.none;
    case "calm":
      return words.calm(summary.total);
    case "unsure":
      return words.unsure(summary.unsure.length);
    default: {
      const parts: string[] = [];
      if (summary.alarm.length > 0) parts.push(words.alarm(summary.alarm.length));
      if (summary.open.length > 0) parts.push(words.open(summary.open.length));
      // floor-ok: silent is a field of our own summary and of our own words, not a browser API
      if (summary.silent.length > 0) parts.push(words.silent(summary.silent.length));
      return parts.join(" ");
    }
  }
}
