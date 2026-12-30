// Settings for the demo, until people can make them with the pencil (contract 2.1). Made from the
// house that is shown, so they fit every house, and merged by the same code as the panel's.
import { mergeSettings } from "../src/data/settings.ts";
import type { HomeSettings } from "../src/home/types.ts";
import type { DemoHouse, DemoSettings } from "./types.ts";

/** "example": the order turned around, without the room that would come first. */
export function demoSettings(house: DemoHouse, wanted: DemoSettings): HomeSettings | undefined {
  if (wanted === "none") return undefined;
  const order = house.areas.map((area) => area.id).reverse();
  // Without a prototype, so that a room with the id `__proto__` is one of them.
  const rooms: Record<string, { hidden: boolean }> = Object.create(null);
  for (const id of wanted === "hidden" ? order : order.slice(0, 1)) rooms[id] = { hidden: true };
  return mergeSettings({ rooms_order: order, rooms });
}
