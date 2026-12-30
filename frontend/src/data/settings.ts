// The settings that the pages see: the house and the user, merged (docs/contracts/2.1-settings.md,
// section 6). The only place that merges. Pure. Everything that comes in is hostile: what has the
// wrong type is ignored, and ids live in Maps and Sets, so a name such as `__proto__` is plain data.
import { lookOf } from "../design/look.ts";
import type { HomeSettings, HomeSnapshot } from "../home/types.ts";

/** The version of the format, the same as SETTINGS_VERSION of the integration (a test compares them). */
export const SETTINGS_VERSION = 3;

type Layer = Readonly<Record<string, unknown>> | null | undefined;

/** One field of anything at all. */
const field = (from: unknown, key: string): unknown => (from as Layer)?.[key];

export function mergeSettings(...layers: readonly unknown[]): HomeSettings {
  let order: string[] = [];
  const hiddenRooms = new Set<string>();
  // From the lowest layer up: each says what comes first and what is hidden, the rest stays.
  for (const layer of layers) {
    const listed = field(layer, "rooms_order");
    if (Array.isArray(listed)) order = [...listed.filter((id) => typeof id === "string"), ...order];
    const rooms = Object(field(layer, "rooms")) as object;
    for (const id of Object.keys(rooms)) {
      const hidden = field(field(rooms, id), "hidden");
      if (hidden === true) hiddenRooms.add(id);
      if (hidden === false) hiddenRooms.delete(id);
    }
  }
  // The highest layer that says something about it decides.
  const look = lookOf((key) =>
    layers.reduce<unknown>((below, layer) => field(layer, key) ?? below, undefined),
  );
  return { roomsOrder: Array.from(new Set(order)), hiddenRooms, look };
}

/** The same home with other settings, for a preview: nothing is sent and nothing is stored. */
export const withSettings = (home: HomeSnapshot, settings: HomeSettings): HomeSnapshot => ({
  ...home,
  settings,
});
