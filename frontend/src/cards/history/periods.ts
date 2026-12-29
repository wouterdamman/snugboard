// The periods of the history pop-up (contract 1.4 to 1.7, section 6) and which items have one.
// Every period ends at the moment the pop-up opened, so a longer period contains the shorter one.
// Pure: no DOM, so that node can test it.
import { domainKey } from "../../data/kinds.ts";
import type { Item } from "../../data/types.ts";
import type { HistoryShape } from "../../home/types.ts";
import { HISTORY_KINDS } from "../history-event.ts";

export type PeriodId = "hours24" | "days7" | "days30";

export const PERIOD_IDS: readonly PeriodId[] = ["hours24", "days7", "days30"];

const HOUR_MS = 3_600_000;

export const PERIOD_MS: Readonly<Record<PeriodId, number>> = {
  hours24: 24 * HOUR_MS,
  days7: 7 * 24 * HOUR_MS,
  days30: 30 * 24 * HOUR_MS,
};

/** How many buckets a numeric history asks for: about a quarter of an hour, an hour, four hours. */
export const PERIOD_BUCKETS: Readonly<Record<PeriodId, number>> = {
  hours24: 96,
  days7: 168,
  days30: 180,
};

/** [start, end) of a period. `end` is the moment the pop-up opened, for every period. */
export function periodRange(openedAt: number, id: PeriodId): { start: number; end: number } {
  return { start: openedAt - PERIOD_MS[id], end: openedAt };
}

/**
 * The shape of the history of an item, or null when it has none. A temperature, a humidity and a
 * battery percentage are numbers; a battery sensor that is only low or not is spans, like a door.
 */
export function shapeOf(item: Pick<Item, "kind" | "entity">): HistoryShape | null {
  if (!HISTORY_KINDS.includes(item.kind)) return null;
  switch (item.kind) {
    case "temperature":
    case "humidity":
      return "numeric";
    case "battery":
      if (domainKey(item.entity) === "sensor") return "numeric";
      return domainKey(item.entity) === "binary_sensor" ? "spans" : null;
    default:
      return "spans";
  }
}
