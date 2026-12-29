// How a card asks the page to show the history of an item. Built like navigate.ts: a card never
// opens anything itself, it sends this event and the root decides. `entityId` is data (hostile
// input): the receiver looks it up in the snapshot and ignores an id it does not know. Nothing
// here calls a service; the history pop-up has no way to do that either.
import type { ItemKind } from "../data/kinds.ts";
import { isEntityId } from "../home/text.ts";

export const HISTORY_EVENT = "snugboard-history";

export interface HistoryDetail {
  readonly entityId: string;
}

declare global {
  interface HTMLElementEventMap {
    "snugboard-history": CustomEvent<HistoryDetail>;
  }
}

/** Sent by a card. It bubbles through shadow roots, so the root hears it wherever the card is. */
export function sendHistory(from: EventTarget, detail: HistoryDetail): void {
  from.dispatchEvent(
    new CustomEvent<HistoryDetail>(HISTORY_EVENT, { detail, bubbles: true, composed: true }),
  );
}

/** For the receiver: the detail of the event, or null when it is not a well-formed one. */
export function historyDetail(event: Event): HistoryDetail | null {
  const detail = (event as CustomEvent<unknown>).detail;
  if (typeof detail !== "object" || detail === null) return null;
  const { entityId } = detail as { entityId?: unknown };
  return isEntityId(entityId) ? { entityId } : null;
}

/**
 * The kinds that have a history, as spans (a state and how long it lasted) or as numbers
 * (contract 1.4 to 1.7, section 6). A card shows the history button only for these.
 */
export const HISTORY_KINDS: readonly ItemKind[] = [
  "light",
  "light_group",
  "switch",
  "door",
  "window",
  "garage_door",
  "gate",
  "motion",
  "lock",
  "temperature",
  "humidity",
  "battery",
];
