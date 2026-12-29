// The helper that every card test of 1.4 to 1.7 uses (unit side): make a card with one item and
// read what it shows, without a page. A face per state is one line:
//   faceOf(SwitchCard, entity("switch.a", "on")) -> { icon, word, tone, detail }
// The notices (loading, old data, silent) come out of the same call, because they are decided by
// the base, not by the card.
import type { Face, ItemCard } from "../../../../src/cards/base/item-card.ts";
import type { Entity, HomeSnapshot } from "../../../../src/home/types.ts";
import { snapshotOf } from "../../data/support/snapshots.ts";

export { entity } from "../../data/support/snapshots.ts";

export interface CardOptions {
  readonly freshness?: HomeSnapshot["freshness"];
  readonly connection?: HomeSnapshot["connection"];
  readonly language?: string;
  readonly now?: number;
  /** Other entities of the house, for groups. */
  readonly others?: readonly Entity[];
}

/** A card with the item set. `Class` is the card, for example `SwitchCard`. */
export function cardOf<T extends ItemCard>(
  Class: new () => T,
  item: Entity,
  options: CardOptions = {},
): T {
  const card = new Class();
  const home = snapshotOf({
    entities: [item, ...(options.others ?? [])],
    freshness: options.freshness ?? "live",
  });
  card.home = { ...home, connection: options.connection ?? "connected" };
  card.itemId = item.id;
  card.language = options.language ?? "en";
  if (options.now !== undefined) {
    const now = options.now;
    card.now = () => now;
  }
  return card;
}

/** What the head of the card shows for this entity, after the notices have had their say. */
export function faceOf<T extends ItemCard>(
  Class: new () => T,
  item: Entity,
  options: CardOptions = {},
): Face {
  const card = cardOf(Class, item, options);
  return card.describe(card.currentItem());
}
