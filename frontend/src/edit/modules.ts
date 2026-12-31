// Changes to the modules in one layer, as plain data (docs/contracts/3.2-modules.md, section 6). Pure. Ids,
// keys and states are hostile input: they are compared and stored, never turned into anything.
import type { Item } from "../data/types.ts";
import { parseDecimal } from "../home/text.ts";
import { hasCondition, NEEDS_CONDITION } from "../modules/going-on.ts";
import type { ModuleName, NowRow } from "../modules/options.ts";
import { type Layer, mapOf, own, ownRows, put } from "./layers.ts";

/** One option of a module. `below` is the layer under this one: what it says already is not stored. */
export function withOption(
  layer: Layer,
  below: Layer,
  module: ModuleName,
  key: string,
  value: unknown,
): Layer {
  const under = own(mapOf(own(mapOf(own(below, "modules")), module)), key);
  const modules = mapOf(own(layer, "modules"));
  const next = value === (under ?? false) ? undefined : value;
  return put(layer, "modules", put(modules, module, put(mapOf(own(modules, module)), key, next)));
}

const nowOf = (layer: Layer) => mapOf(own(mapOf(own(layer, "modules")), "now"));
const withNow = (layer: Layer, now: Layer) =>
  put(layer, "modules", put(mapOf(own(layer, "modules")), "now", now));

/** Fields of one row. A value that is undefined takes the field away. */
export function withRow(layer: Layer, key: string, fields: Layer): Layer {
  const rows = ownRows(layer);
  let row = mapOf(own(rows, key));
  for (const name of Object.keys(fields)) row = put(row, name, fields[name]);
  return withNow(layer, put(nowOf(layer), "rows", put(rows, key, row)));
}

/** The longest key that the format takes. */
const MAX_KEY = 40;

/**
 * A row for a thing. Its key comes from the thing and not from a number: a person who hid a row of the
 * house must not hide another one that comes later.
 */
export function withNewRow(layer: Layer, taken: readonly string[], item: Item): Layer {
  const start = Array.from(item.id)
    .slice(0, MAX_KEY - 4)
    .join("");
  let key = start;
  for (let count = 2; taken.includes(key); count += 1) key = `${start}-${count}`;
  return withRow(layer, key, {
    entity: item.id,
    // Nothing is chosen yet, so it does not show yet.
    is: NEEDS_CONDITION.has(item.entity.domain) && !isNumber(item) ? [] : undefined,
    open: item.roomId === null ? undefined : "room",
  });
}

export function withoutRow(layer: Layer, key: string): Layer {
  const now = nowOf(layer);
  const order = own(now, "rows_order");
  const rest = Array.isArray(order) ? order.filter((name) => name !== key) : [];
  return withNow(
    layer,
    put(
      put(now, "rows", put(ownRows(layer), key, undefined)),
      "rows_order",
      rest.length === 0 ? undefined : rest,
    ),
  );
}

/** One place earlier or later. `keys` is the order of now. */
export function withMoved(layer: Layer, keys: readonly string[], key: string, by: 1 | -1): Layer {
  const at = keys.indexOf(key);
  const other = keys[at + by];
  if (at < 0 || other === undefined) return layer;
  const next = keys.slice();
  next[at] = other;
  next[at + by] = key;
  return withNow(layer, put(nowOf(layer), "rows_order", next));
}

export const isNumber = (item: Item): boolean =>
  item.entity.state?.attributes.get("unit_of_measurement") !== undefined ||
  parseDecimal(item.entity.state?.value) !== null;

/** "more": somebody combined conditions, which this page does not make. */
export type When = "auto" | "is" | "isNot" | "above" | "below" | "more";

export function whenOf(row: NowRow): When {
  const used = (["is", "isNot", "above", "below"] as const).filter(
    (name) => row[name] !== undefined,
  );
  return used.length > 1 ? "more" : (used[0] ?? "auto");
}

/** The conditions that fit a thing. */
export const whensFor = (item: Item): readonly When[] =>
  isNumber(item) && NEEDS_CONDITION.has(item.entity.domain)
    ? ["above", "below"]
    : NEEDS_CONDITION.has(item.entity.domain)
      ? ["is", "isNot"]
      : ["auto", "is", "isNot"];

const FIELD = { is: "is", isNot: "is_not", above: "above", below: "below" } as const;

/** Only this condition, in place of every other. */
export function withWhen(layer: Layer, key: string, when: When, value: unknown): Layer {
  const none = { is: undefined, is_not: undefined, above: undefined, below: undefined };
  return withRow(
    layer,
    key,
    when === "auto" || when === "more" ? none : { ...none, [FIELD[when]]: value },
  );
}

/** So many states to choose from. A select of a device has a few. */
const MAX_STATES = 60;
const MAX_LENGTH = 80;

/** The states that can be ticked: what it can have, what it has now, and what was ticked before. */
export function statesFor(item: Item, ticked: readonly string[]): readonly string[] {
  const options = item.entity.state?.attributes.get("options");
  const now = item.report === "live" ? [item.entity.state?.value] : [];
  const usual = NEEDS_CONDITION.has(item.entity.domain) ? [] : ["on", "off"];
  const all = [...ticked, ...(Array.isArray(options) ? options : usual), ...now].filter(
    (state): state is string =>
      typeof state === "string" &&
      state.trim() !== "" &&
      state.length <= MAX_LENGTH &&
      state !== "unavailable" &&
      state !== "unknown",
  );
  return Array.from(new Set(all)).slice(0, Math.max(MAX_STATES, ticked.length));
}

/** Whether a row can never show, because nothing is chosen for it yet. */
export const neverShows = (row: NowRow, item: Item): boolean =>
  row.is?.length === 0 || (NEEDS_CONDITION.has(item.entity.domain) && !hasCondition(row));
