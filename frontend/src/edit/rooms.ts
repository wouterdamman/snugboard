// The rooms while somebody changes the home: which ones there are, in what order, and what a move
// or a hidden room does to the settings. Pure.
import { modelOf } from "../data/cache.ts";
import { mergeSettings, withSettings } from "../data/settings.ts";
import type { HomeModel } from "../data/types.ts";
import type { HomeSnapshot } from "../home/types.ts";
import { type Layer, same, withRoomsOrder } from "./layers.ts";

/** The home with every room in its place, also the hidden ones: a person must be able to find them. */
export function withHiddenRooms(home: HomeSnapshot): HomeModel {
  return modelOf(
    withSettings(home, {
      ...home.settings,
      roomsOrder: home.settings?.roomsOrder ?? [],
      hiddenRooms: new Set(),
    }),
  );
}

/** The rooms of a floor, in the order that they have without the layer that a person changes. */
export function orderBelow(home: HomeSnapshot, below: Layer, floorId: string | null) {
  const model = withHiddenRooms(withSettings(home, mergeSettings(below)));
  return model.floors.find((floor) => floor.id === floorId)?.roomIds ?? [];
}

/** The same list with one thing in another place. */
export function moved<T>(list: readonly T[], from: number, to: number): T[] {
  const next = list.slice();
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

/**
 * The rooms of one floor in this order. The layer lists only the floors that a person changed, so a
 * later change of another floor by the house still shows. The order that would be there anyway is not
 * stored.
 */
export function withFloorOrder(
  layer: Layer,
  order: readonly string[],
  below: readonly string[],
): Layer {
  const listed = Array.isArray(layer.rooms_order) ? (layer.rooms_order as unknown[]) : [];
  const others = listed.filter((id): id is string => typeof id === "string" && !order.includes(id));
  return withRoomsOrder(layer, same(order, below) ? others : [...others, ...order]);
}
