// Changes to one layer of the settings, as plain data (docs/contracts/2.3a-edit-base.md, section 2).
// Pure: every function gives a new layer and changes nothing. Ids are hostile, so a key is only read
// when the object itself has it: `__proto__` is an id like any other.

import type { HomeSettings, HomeSnapshot } from "../home/types.ts";

export type Layer = Readonly<Record<string, unknown>>;

/** The lists of the safety settings, by their key (contract 2.5b). */
export const SAFETY_LISTS = [
  "deliberate",
  "not_asked",
  "inside",
  "not_watched",
  "expected",
] as const;

export const isLayer = (value: unknown): value is Layer =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const has = (from: Layer, key: string): boolean => Object.prototype.hasOwnProperty.call(from, key);
export const own = (from: Layer, key: string): unknown => (has(from, key) ? from[key] : undefined);
export const mapOf = (value: unknown): Layer => (isLayer(value) ? value : {});

/** The rows of the module Now that this layer says something about, by their key. */
export const ownRows = (layer: Layer): Layer =>
  ["modules", "now", "rows"].reduce<Layer>((from, key) => mapOf(own(from, key)), layer);

/** The same settings, whatever the order of the keys. */
export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b))
    return a.length === b.length && a.every((value, index) => same(value, b[index]));
  if (!isLayer(a) || !isLayer(b)) return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => has(b, key) && same(a[key], b[key]))
  );
}

/** `key` with another value, or without it. An empty object says nothing, so it goes too. */
export function put(from: Layer, key: string, value: unknown): Layer {
  const next: Record<string, unknown> = { ...from };
  // A computed key in a literal makes a key of the object itself, also for `__proto__`.
  if (value !== undefined && !(isLayer(value) && Object.keys(value).length === 0))
    return { ...next, [key]: value };
  delete next[key];
  return next;
}

/**
 * What a person changed between `base` and `mine`, on top of `theirs`. Per setting: what the person
 * did not touch is as in `theirs`, and where both changed the same setting the person here wins. The
 * order of the rooms is one setting. In a list of the safety settings every thing is one: what somebody
 * else put on it just now does not fall off again without a word.
 */
export function rebase(base: Layer, mine: Layer, theirs: Layer): Layer {
  let next = theirs;
  for (const key of Array.from(new Set([...Object.keys(base), ...Object.keys(mine)]))) {
    const [was, is, other] = [own(base, key), own(mine, key), own(theirs, key)];
    if (same(was, is)) continue;
    const group = [was, is, other].every((value) => value === undefined || isLayer(value));
    next = put(
      next,
      key,
      group
        ? rebase(mapOf(was), mapOf(is), mapOf(other))
        : SAFETY_LISTS.some((list) => list === key)
          ? joined(was, is, other)
          : is,
    );
  }
  return next;
}

function joined(was: unknown, is: unknown, other: unknown): readonly unknown[] | undefined {
  const [before, mine, theirs] = [was, is, other].map((list) =>
    Array.isArray(list) ? (list as unknown[]) : [],
  ) as [unknown[], unknown[], unknown[]];
  const all = [
    ...theirs.filter((id) => mine.includes(id) || !before.includes(id)),
    ...mine.filter((id) => !before.includes(id) && !theirs.includes(id)),
  ];
  return all.length === 0 ? undefined : all.sort();
}

/** These rooms first, in this order. */
export const withRoomsOrder = (layer: Layer, order: readonly string[]): Layer =>
  put(layer, "rooms_order", order.length === 0 ? undefined : order);

/** A room hidden or shown. `below` is the layer under this one: what it says already is not stored. */
export function withRoomHidden(layer: Layer, below: Layer, id: string, hidden: boolean): Layer {
  const under = own(mapOf(own(mapOf(own(below, "rooms")), id)), "hidden") === true;
  const rooms = mapOf(own(layer, "rooms"));
  const room = put(mapOf(own(rooms, id)), "hidden", hidden === under ? undefined : hidden);
  return put(layer, "rooms", put(rooms, id, room));
}

/**
 * One setting of the look. `normal` is what a missing key means. What the layer below says anyway is
 * not stored, so a later change of the house still shows.
 */
export function withSetting(
  layer: Layer,
  below: Layer,
  key: string,
  value: unknown,
  normal: unknown,
): Layer {
  return put(layer, key, value === (own(below, key) ?? normal) ? undefined : value);
}

/** The keys that are about how the dashboard looks. */
export const LOOK_KEYS: readonly string[] = [
  "theme",
  "accent",
  "text_scale",
  "font",
  "language",
  "high_contrast",
  "extra_labels",
  "reduce_motion",
];

/** One thing that somebody else saved while a person was busy. */
export interface OtherChange {
  /** "other" is everything that has no words of its own. */
  readonly what: "order" | "hidden" | "shown" | "look" | "other";
  /** The room, when it is about one. */
  readonly room?: string;
  /** The person here changed the same thing, and that is what stays. */
  readonly mine: boolean;
}

/**
 * What is different in `theirs`, compared with the `base` that both started from. `below` is the layer
 * under it: a room that the layer says nothing about any more is as it says there.
 */
export function otherChanges(base: Layer, mine: Layer, theirs: Layer, below: Layer): OtherChange[] {
  const found: OtherChange[] = [];
  let rest = false;
  let look: boolean | null = null;
  const looks = (path: readonly string[]) => {
    const at = (from: Layer): unknown =>
      path.reduce<unknown>((value, key) => own(mapOf(value), key), from);
    const [was, is, other] = [at(base), at(mine), at(theirs)];
    return { changed: !same(was, other), mine: !same(was, is) && !same(is, other), other };
  };
  const order = looks(["rooms_order"]);
  if (order.changed) found.push({ what: "order", mine: order.mine });
  const [wasRooms, theirRooms] = [mapOf(own(base, "rooms")), mapOf(own(theirs, "rooms"))];
  for (const id of new Set([...Object.keys(wasRooms), ...Object.keys(theirRooms)])) {
    const hidden = looks(["rooms", id, "hidden"]);
    const under = own(mapOf(own(mapOf(own(below, "rooms")), id)), "hidden");
    if (hidden.changed)
      found.push({
        what: (hidden.other ?? under) === true ? "hidden" : "shown",
        room: id,
        mine: hidden.mine,
      });
    const others = (from: Layer) => put(mapOf(own(from, id)), "hidden", undefined);
    if (!same(others(wasRooms), others(theirRooms))) rest = true;
  }
  for (const key of new Set([...Object.keys(base), ...Object.keys(theirs)]))
    if (key !== "rooms" && key !== "rooms_order") {
      const one = looks([key]);
      if (one.changed && LOOK_KEYS.includes(key)) look = look === true || one.mine;
      else if (one.changed) rest = true;
    }
  if (look !== null) found.push({ what: "look", mine: look });
  if (rest) found.push({ what: "other", mine: false });
  return found;
}

/**
 * The same home with other settings, for a preview: nothing is sent and nothing is stored. The safety
 * settings stay: they are in no layer.
 */
export const withSettings = (home: HomeSnapshot, settings: HomeSettings): HomeSnapshot => ({
  ...home,
  settings: { ...home.settings, ...settings },
});
