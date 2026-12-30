// The settings that the pages see: the house and the user, merged (docs/contracts/2.1-settings.md,
// section 6). The only place that merges. Pure. Everything that comes in is hostile: what has the
// wrong type is ignored, and ids live in Maps and Sets, so a name such as `__proto__` is plain data.
import type { HomeSettings, HomeSnapshot } from "../home/types.ts";

/** The version of the format, the same as SETTINGS_VERSION of the integration (a test compares them). */
export const SETTINGS_VERSION = 2;

type Raw = Readonly<Record<string, unknown>>;

const raw = (value: unknown): Raw =>
  typeof value === "object" && value !== null ? (value as Raw) : {};

/** Puts what `layer` says over what is in the sets: a layer only holds what differs. */
function apply(layer: unknown, order: Set<string>, hidden: Set<string>): Set<string> {
  const { rooms_order: listed, rooms } = raw(layer);
  // The ids that this layer puts first, and then the rest as it was.
  const next = new Set<string>();
  if (Array.isArray(listed)) for (const id of listed) if (typeof id === "string") next.add(id);
  order.forEach((id) => {
    next.add(id);
  });
  const settings = raw(rooms);
  for (const id of Object.keys(settings)) {
    const wanted = raw(settings[id]).hidden;
    if (wanted === true) hidden.add(id);
    else if (wanted === false) hidden.delete(id);
  }
  return next;
}

export function mergeSettings(house: unknown, user?: unknown): HomeSettings {
  const hiddenRooms = new Set<string>();
  const roomsOrder = apply(user, apply(house, new Set(), hiddenRooms), hiddenRooms);
  return { roomsOrder: Array.from(roomsOrder), hiddenRooms };
}

/** Whether both give the same pages, so that an answer without news draws nothing. */
export function sameSettings(a: HomeSettings, b: HomeSettings): boolean {
  const list = (settings: HomeSettings) =>
    JSON.stringify([settings.roomsOrder, Array.from(settings.hiddenRooms).sort()]);
  return list(a) === list(b);
}

/** The same home with other settings, for a preview: nothing is sent and nothing is stored. */
export const withSettings = (home: HomeSnapshot, settings: HomeSettings): HomeSnapshot => ({
  ...home,
  settings,
});
