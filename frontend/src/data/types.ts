// The model that cards see: a snapshot sorted into floors, rooms and typed items (docs/contracts/
// 1.2-data-layer.md, section 2). Immutable. Types only.
import type { Entity, HomeSnapshot } from "../home/types.ts";
import type { ItemKind } from "./kinds.ts";

export interface HomeModel {
  readonly snapshot: HomeSnapshot;
  /** Sorted by level, floors without a level last, then the rooms without a floor (id null). */
  readonly floors: readonly FloorGroup[];
  readonly rooms: ReadonlyMap<string, Room>;
  /** Every entity, hidden ones too. */
  readonly items: ReadonlyMap<string, Item>;
  /** Visible, and no room: no area, or an area that does not exist. */
  readonly unassigned: readonly Item[];
  /** Everything of a safety kind, hidden or not. */
  readonly safety: readonly Item[];
}

export interface FloorGroup {
  /** Null for the rooms that have no floor. */
  readonly id: string | null;
  /** Cleaned. Empty for the group without a floor: the card picks a word. */
  readonly name: string;
  /** The rooms to show, in the order to show them. A hidden room is only in `HomeModel.rooms`. */
  readonly roomIds: readonly string[];
}

export interface Room {
  readonly id: string;
  /** Cleaned. */
  readonly name: string;
  /** Null when the area has no floor, or a floor that does not exist. */
  readonly floorId: string | null;
  /** Visible items, no config or diagnostic ones. */
  readonly items: readonly Item[];
  /** Safety items of the room, hidden or not. */
  readonly safety: readonly Item[];
  /** What gives the temperature of the room, and why (decision 0020). */
  readonly temperature: RoomReading;
  readonly humidity: RoomReading;
}

export interface RoomReading {
  readonly item: Item | null;
  /** The area names it, it is the one thermostat of the room, or the only sensor of its kind there. */
  readonly from: "named" | "thermostat" | "only" | null;
}

/**
 * What an item reports: "live" is available, "silent" is unavailable or unknown, "missing" has no
 * state at all, "unused" is `unknown` for a domain where that is the normal state of a thing that
 * was not used yet (a button, a scene). Everything but "live" says nothing about the state.
 */
export type Report = "live" | "silent" | "missing" | "unused";

export interface Item {
  readonly id: string;
  readonly kind: ItemKind;
  readonly entity: Entity;
  /** Cleaned. The id when nothing is left of the name. */
  readonly name: string;
  readonly roomId: string | null;
  /** `requiresDeliberateAction`, worked out once. */
  readonly deliberate: boolean;
  /** Groups only: the ids in the attribute `entity_id`, cleaned and capped, never the item itself. */
  readonly members: readonly string[];
  readonly report: Report;
  /**
   * What the safety settings say about it (contract 2.5b). "less": it is inside or off the Security page,
   * and only an alarm of it counts. "must": it has to be there, and it does not report.
   */
  readonly watch?: "less" | "must" | undefined;
}
