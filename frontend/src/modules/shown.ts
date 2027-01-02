// Apart from facts.ts, which brings the words of Home along: the Media page needs only this.
import type { HomeModel, Item } from "../data/types.ts";

/** What the pages of the house show: hidden rooms and things are not in it. */
export function shownItems(model: HomeModel): readonly Item[] {
  const items: Item[] = [];
  for (const { roomIds } of model.floors)
    for (const id of roomIds) items.push(...(model.rooms.get(id)?.items ?? []));
  return items.concat(model.unassigned);
}
