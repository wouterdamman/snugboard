// Which thing gives the temperature and the humidity of a room (decision 0020). Pure. Counts what
// exists, never what reports now: otherwise a second sensor that drops out makes the one in the
// fridge "the only one", and the number changes its source without a word.
import type { ItemKind } from "./kinds.ts";
import type { Item, RoomReading } from "./types.ts";

const NONE: RoomReading = { item: null, from: null };

const only = (items: readonly Item[], from: "thermostat" | "only"): RoomReading => {
  const [single] = items;
  return items.length === 1 && single !== undefined ? { item: single, from } : NONE;
};

/**
 * - The sensor that the area names always wins, and when it is not one, nothing takes its place.
 * - For a temperature: the thermostat, when the room has exactly one. Two or more give nothing.
 * - Otherwise the sensor, when the room has exactly one of the kind.
 *
 * `visible` are the items of the room without the hidden, config and diagnostic ones.
 */
export function roomReading(
  kind: Extract<ItemKind, "temperature" | "humidity">,
  namedId: string | null,
  items: ReadonlyMap<string, Item>,
  visible: readonly Item[],
): RoomReading {
  if (namedId !== null) {
    const named = items.get(namedId);
    return named?.kind === kind ? { item: named, from: "named" } : NONE;
  }
  if (kind === "temperature") {
    const thermostats = visible.filter((item) => item.kind === "climate");
    if (thermostats.length > 0) return only(thermostats, "thermostat");
  }
  // Without a state a sensor does not say what it measures, so nobody knows how many there are.
  if (visible.some((item) => item.entity.domain === "sensor" && item.entity.state === null))
    return NONE;
  return only(
    visible.filter((item) => item.kind === kind),
    "only",
  );
}
