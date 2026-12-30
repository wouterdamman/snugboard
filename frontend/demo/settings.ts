// Settings for the demo, until people can make them with the pencil (contract 2.1). Made from the
// house that is shown, so they fit every house, and merged by the same code as the panel's.
import { mergeSettings } from "../src/data/settings.ts";
import type { HomeSettings } from "../src/home/types.ts";
import type { DemoHouse, DemoSettings } from "./types.ts";

/** "example": the order turned around, without the room that would come first. */
export function demoSettings(house: DemoHouse, wanted: DemoSettings): HomeSettings | undefined {
  if (wanted === "none") return undefined;
  const ids = house.areas.map((area) => area.id);
  if (wanted === "hidden")
    return mergeSettings({
      rooms: Object.fromEntries(ids.map((id) => [id, { hidden: true }])),
    });
  const order = ids.reverse();
  return mergeSettings({
    rooms_order: order,
    rooms: Object.fromEntries(order.slice(0, 1).map((id) => [id, { hidden: true }])),
  });
}
