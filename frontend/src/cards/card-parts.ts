// The cards that not every page needs, in files that are fetched when a page shows them
// (contract 1.9, section 8). The small cards come with the pages (card-for.ts). This file is in the first
// load: the shell asks for the parts of a page together with the page itself.
import { loadPart, type PartResult } from "../app/load-part.ts";
import { domainKey, type ItemKind } from "../data/kinds.ts";
import type { Item } from "../data/types.ts";

/** `security`, `energy`, `remote` and `speakers` are not cards but pages: no other page needs their code. `group`: a speaker on Home. */
export type CardPart =
  | "camera"
  | "climate"
  | "controls"
  | "covers"
  | "energy"
  | "entries"
  | "group"
  | "lamps"
  | "media"
  | "other"
  | "remote"
  | "security"
  | "speakers";

const PART_OF: Partial<Record<ItemKind, CardPart>> = {
  light: "lamps",
  light_group: "lamps",
  cover: "covers",
  fan: "covers",
  climate: "climate",
  lock: "entries",
  alarm_panel: "entries",
  media: "media",
  camera: "camera",
  vacuum: "camera",
  valve: "other",
  siren: "other",
  control: "controls",
  other: "other",
};

/** Operated when the entity is a cover, and only shown when it is a binary sensor. */
export const COVER_ENTRIES: readonly ItemKind[] = ["garage_door", "gate", "door", "window"];

/** The part with the card of this item, or null when the card comes with the pages. */
export function partOf(item: Pick<Item, "kind" | "entity">): CardPart | null {
  if (COVER_ENTRIES.includes(item.kind))
    return domainKey(item.entity) === "cover" ? "entries" : null;
  return PART_OF[item.kind] ?? null;
}

// Constants, because `loadPart` shares one import between two calls with the same function.
const IMPORTERS: Readonly<Record<CardPart, () => Promise<{ CARDS?: unknown }>>> = {
  camera: () => import("./parts/camera.ts"),
  climate: () => import("./parts/climate.ts"),
  controls: () => import("./parts/controls.ts"),
  covers: () => import("./parts/covers.ts"),
  energy: () => {
    // What asks Home Assistant for its meters comes along: else that question waits for a file of its own.
    import("../home/energy.ts").catch(() => 0);
    return import("./parts/energy.ts");
  },
  entries: () => import("./parts/entries.ts"),
  group: () => import("./parts/group.ts"),
  lamps: () => import("./parts/lamps.ts"),
  media: () => import("./parts/media.ts"),
  other: () => import("./parts/other.ts"),
  remote: () => import("./parts/remote.ts"),
  security: () => import("./parts/security.ts"),
  speakers: () => import("./parts/speakers.ts"),
};

/** The parts that are fetched ahead. Not `controls`, `energy`, `group`, `remote` and `speakers`: most homes have none, and then it costs nothing. */
export const CARD_PARTS = (Object.keys(IMPORTERS) as CardPart[]).filter(
  (part) => !/^(controls|energy|group|remote|speakers)$/.test(part),
);

/**
 * Asks for all the files of a part at once. The shell gives it (`preloadFiles`): the build can only
 * fill the list of files in in the entry, and this file is in a chunk.
 */
let preload: (part: CardPart) => void = () => undefined;
export function preloadCardPartsWith(ask: (part: CardPart) => void): void {
  preload = ask;
}

type PartState = "loading" | PartResult;
const states = new Map<CardPart, PartState>();
/** The parts that a page or a card on the screen asked for. Only their failure is worth a message. */
const needed = new Set<CardPart>();
const listeners = new Set<() => void>();

function set(part: CardPart, state: PartState): void {
  states.set(part, state);
  for (const listener of Array.from(listeners)) listener();
}

/** Fetches the parts that are not here and not on their way. A part that failed is asked again. */
export function fetchCardParts(parts: Iterable<CardPart>): void {
  for (const part of parts) {
    const state = states.get(part);
    if (state === "loading" || state === "ready") continue;
    preload(part);
    set(part, "loading");
    void loadPart(IMPORTERS[part], (file) => file.CARDS === true, undefined, {
      // It came after we said that it did not: the cards are drawn after all.
      onLate: () => set(part, "ready"),
    }).then((result) => set(part, result));
  }
}

/** Fetches ahead what nobody asked for yet. A part that failed stays so: the page says it, with a button. */
export function fetchOtherCardParts(): void {
  fetchCardParts(CARD_PARTS.filter((part) => !states.has(part)));
}

/** The same, for something that is on the screen: a failure is said on the page. */
export function needCardParts(parts: Iterable<CardPart>): void {
  for (const part of parts) needed.add(part);
  fetchCardParts(parts);
}

/** The file of a page that is a part: null when nobody asked for it yet. */
export const partState = (part: CardPart): PartState | null => states.get(part) ?? null;

/** What the page says about the parts it needs: `broken` when only a reload can help. */
export function neededCardParts(): "loading" | "ready" | "failed" | "broken" {
  const all = Array.from(needed).map((part) => states.get(part));
  if (all.includes("broken")) return "broken";
  if (all.includes("failed")) return "failed";
  return all.includes("loading") ? "loading" : "ready";
}

/** Fetches the needed parts that did not arrive again. */
export function retryCardParts(): void {
  fetchCardParts(Array.from(needed));
}

/** Calls `listener` when the state of a part changes. Returns the function that stops it. */
export function onCardParts(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
