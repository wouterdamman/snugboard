// Changes to one layer of the settings, as plain data (docs/contracts/2.3a-edit-base.md, section 2).
// Pure: every function gives a new layer and changes nothing. Ids are hostile, so a key is only read
// when the object itself has it: `__proto__` is an id like any other.

export type Layer = Readonly<Record<string, unknown>>;

export const isLayer = (value: unknown): value is Layer =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const has = (from: Layer, key: string): boolean => Object.prototype.hasOwnProperty.call(from, key);
const own = (from: Layer, key: string): unknown => (has(from, key) ? from[key] : undefined);
const mapOf = (value: unknown): Layer => (isLayer(value) ? value : {});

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
 * did not touch is as in `theirs`, and where both changed the same setting the person here wins. A
 * list is one setting.
 */
export function rebase(base: Layer, mine: Layer, theirs: Layer): Layer {
  let next = theirs;
  for (const key of Array.from(new Set([...Object.keys(base), ...Object.keys(mine)]))) {
    const [was, is, other] = [own(base, key), own(mine, key), own(theirs, key)];
    if (same(was, is)) continue;
    const group = [was, is, other].every((value) => value === undefined || isLayer(value));
    next = put(next, key, group ? rebase(mapOf(was), mapOf(is), mapOf(other)) : is);
  }
  return next;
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
