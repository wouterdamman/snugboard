// The settings that the pages see: the house and the user, merged (docs/contracts/2.1-settings.md,
// section 6). The only place that merges. Pure. Everything that comes in is hostile: what has the
// wrong type is ignored, and ids live in Maps and Sets, so a name such as `__proto__` is plain data.
import { lookOf } from "../design/look.ts";
import type { HomeSettings, RoomSettings, Safety } from "../home/types.ts";

/** The version of the format, the same as SETTINGS_VERSION of the integration (a test compares them). */
export const SETTINGS_VERSION = 6;

type Layer = Readonly<Record<string, unknown>> | null | undefined;

/** One field of anything at all. */
const field = (from: unknown, key: string): unknown => (from as Layer)?.[key];

/** What all layers say at one place, the highest last. The values can still be anything. */
// biome-ignore lint/suspicious/noExplicitAny: hostile, and who reads it checks
export const merged = (layers: readonly unknown[], ...path: readonly string[]): any =>
  Object.assign({}, ...layers.map((layer) => path.reduce(field, layer)));

/** The texts of a list, or nothing when it is not a list. */
const texts = (from: unknown, key: string): string[] | undefined => {
  const list = field(from, key);
  return Array.isArray(list) ? list.filter((id) => typeof id === "string") : undefined;
};

export function mergeSettings(...layers: readonly unknown[]): HomeSettings {
  let order: string[] = [];
  const hiddenRooms = new Set<string>();
  const hiddenItems = new Set<string>();
  const rooms = new Map<string, RoomSettings>();
  const itemNames = new Map<string, string>();
  const each = (
    layer: unknown,
    key: "rooms" | "items",
    hidden: Set<string>,
    take: (id: string, its: unknown) => void,
  ) => {
    const all = Object(field(layer, key)) as object;
    for (const id of Object.keys(all)) {
      const its = field(all, id);
      const hide = field(its, "hidden");
      if (hide === true) hidden.add(id);
      if (hide === false) hidden.delete(id);
      take(id, its);
    }
  };
  // From the lowest layer up: each says what comes first and what is hidden, the rest stays.
  for (const layer of layers) {
    order = [...(texts(layer, "rooms_order") ?? []), ...order];
    each(layer, "rooms", hiddenRooms, (id, its) => {
      const below = rooms.get(id);
      rooms.set(id, {
        name: (field(its, "name") as string | undefined) ?? below?.name,
        // An order says what comes first (decision 0030). The other lists replace the one below.
        order: [...(texts(its, "items_order") ?? []), ...(below?.order ?? [])],
        extra: texts(its, "extra_items") ?? below?.extra ?? [],
        inUseBy: texts(its, "in_use_by") ?? below?.inUseBy,
      });
    });
    each(layer, "items", hiddenItems, (id, its) => {
      const name = field(its, "name");
      if (typeof name === "string") itemNames.set(id, name);
    });
  }
  // The highest layer that says something about it decides.
  const look = lookOf((key) =>
    layers.reduce<unknown>((below, layer) => field(layer, key) ?? below, undefined),
  );
  const modules = layers.map((layer) => field(layer, "modules"));
  const said = JSON.stringify(modules);
  const chosen = (name: string) => {
    const its = merged(modules, name);
    return new Set(its.on ? texts(its, "items") : []);
  };
  const controls = chosen("controls");
  const own = (name: string) => (merged(modules, name).on ? modules : undefined);
  // What operates the charger (contract 3.3d).
  const { on, charger_mode: mode, charger_limit: limit } = merged(modules, "energy");
  if (on) controls.add(mode).add(limit);
  rooms.forEach(({ extra }) => {
    for (const id of extra) controls.add(id);
  });
  return {
    // Only whether there is a file to fetch. That file reads the options (modules/options.ts). A row that
    // the house always shows counts also for who turned Now off.
    modules:
      /"on":true.*"always":true/.test(said) ||
      ["greeting", "now", "controls"].some((name) => merged(modules, name).on)
        ? modules
        : undefined,
    layers: modules,
    roomsOrder: Array.from(new Set(order)),
    hiddenRooms,
    rooms,
    hiddenItems,
    controls,
    remotes: chosen("remote"),
    media: own("media"),
    energy: own("energy"),
    itemNames,
    look,
  };
}

/**
 * Which questions of the setup are open, for whoever looks. Each layer speaks for itself: a person who is
 * done says nothing about the house (decision 0040).
 */
export const setupOf = (house: unknown, user: unknown, admin: unknown): HomeSettings["setup"] => {
  const [all, own] = [house, user].map((layer) => field(layer, "setup_done") !== true);
  return admin && all ? (own ? "all" : "house") : own ? "user" : null;
};

/**
 * The safety settings as the integration sends them. Ids are compared as Home Assistant writes them, so
 * capitals or a space that somebody typed do not make a gate open without a question.
 */
export function safetyOf(raw: unknown): Safety {
  const ids = (key: string) =>
    new Set((texts(raw, key) ?? []).map((id) => id.trim().toLowerCase()));
  const hours = field(raw, "silent_after_hours");
  return {
    deliberate: ids("deliberate"),
    notAsked: ids("not_asked"),
    inside: ids("inside"),
    notWatched: ids("not_watched"),
    expected: ids("expected"),
    oldAfterHours: typeof hours === "number" && hours >= 1 && hours <= 168 ? hours : 24,
  };
}
