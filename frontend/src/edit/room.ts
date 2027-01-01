// What the pencil of a room does to the settings (docs/contracts/2.5a-room.md). Pure. Ids and names are
// hostile input: they are compared and stored, never turned into anything.
import { modelOf } from "../data/cache.ts";
import { CAN_BE_CONTROL, domainKey } from "../data/kinds.ts";
import { type Group, groupsOf } from "../data/order.ts";
import { mergeSettings } from "../data/settings.ts";
import type { HomeModel, Item } from "../data/types.ts";
import type { HomeSnapshot } from "../home/types.ts";
import { isLayer, type Layer, put, same, withSettings } from "./layers.ts";

/** As the integration checks it (`name` in settings.schema.json). */
export const NAME_LIMIT = 80;

const own = (from: unknown, key: string): unknown =>
  isLayer(from) && Object.prototype.hasOwnProperty.call(from, key) ? from[key] : undefined;
const layerOf = (value: unknown): Layer => (isLayer(value) ? value : {});
const idsOf = (value: unknown): readonly string[] | undefined =>
  Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : undefined;

/** One setting of a room or a thing. Undefined takes it out, and what is empty after that goes too. */
function withOne(
  layer: Layer,
  kind: "rooms" | "items",
  id: string,
  key: string,
  value: unknown,
): Layer {
  const all = layerOf(own(layer, kind));
  return put(layer, kind, put(all, id, put(layerOf(own(all, id)), key, value)));
}

const one = (layer: Layer, kind: "rooms" | "items", id: string, key: string): unknown =>
  own(own(own(layer, kind), id), key);

/** A name that somebody typed. Nothing left, or the name that is there anyway: not stored. */
export function withName(
  layer: Layer,
  kind: "rooms" | "items",
  id: string,
  typed: string,
  without: string,
): Layer {
  const name = Array.from(typed.replace(/\s+/g, " ").trim()).slice(0, NAME_LIMIT).join("");
  return withOne(layer, kind, id, "name", name === "" || name === without ? undefined : name);
}

/** The name that this layer gives, or nothing. */
export function nameIn(layer: Layer, kind: "rooms" | "items", id: string): string {
  const name = one(layer, kind, id, "name");
  return typeof name === "string" ? name : "";
}

export function withItemHidden(layer: Layer, below: Layer, id: string, hidden: boolean): Layer {
  const under = one(below, "items", id, "hidden") === true;
  return withOne(layer, "items", id, "hidden", hidden === under ? undefined : hidden);
}

/** The home with every thing in its place, also the hidden ones: a person must be able to find them. */
export function withHiddenItems(home: HomeSnapshot): HomeModel {
  return modelOf(
    withSettings(home, { ...(home.settings ?? mergeSettings()), hiddenItems: new Set() }),
  );
}

export const roomGroups = (model: HomeModel, areaId: string | null): readonly Group[] =>
  groupsOf(model, areaId, true);

/** Things of one group in this order. The layer lists only the groups that a person changed. */
export function withItemsOrder(
  layer: Layer,
  below: Layer,
  home: HomeSnapshot,
  areaId: string,
  order: readonly string[],
): Layer {
  const model = withHiddenItems(withSettings(home, mergeSettings(below)));
  const all = roomGroups(model, areaId).map((group) => group.items.map(({ id }) => id));
  const before = all.map((ids) => ids.filter((id) => order.includes(id))).find((ids) => ids.length);
  const listed = idsOf(one(layer, "rooms", areaId, "items_order")) ?? [];
  const others = listed.filter((id) => !order.includes(id));
  const next = same(order, before) ? others : [...others, ...order];
  return withOne(layer, "rooms", areaId, "items_order", next.length === 0 ? undefined : next);
}

/**
 * A list that takes the place of the one below. An empty list is something else than no list: it says
 * that there is nothing, whatever the house has.
 */
function withList(layer: Layer, below: Layer, areaId: string, key: string, ids: readonly string[]) {
  const under = idsOf(one(below, "rooms", areaId, key));
  const asBelow = same(ids, under ?? []) && (under !== undefined || key === "extra_items");
  return withOne(layer, "rooms", areaId, key, asBelow ? undefined : ids);
}

const listNow = (layer: Layer, below: Layer, areaId: string, key: string) =>
  idsOf(one(layer, "rooms", areaId, key)) ?? idsOf(one(below, "rooms", areaId, key));

export const extraIds = (layer: Layer, below: Layer, areaId: string): readonly string[] =>
  listNow(layer, below, areaId, "extra_items") ?? [];

export function withExtra(layer: Layer, below: Layer, areaId: string, id: string, on: boolean) {
  const others = extraIds(layer, below, areaId).filter((other) => other !== id);
  return withList(layer, below, areaId, "extra_items", on ? [...others, id] : others);
}

/** What makes the room light up. Undefined: whatever is in it. */
export const inUseIds = (layer: Layer, below: Layer, areaId: string) =>
  listNow(layer, below, areaId, "in_use_by");

/** Null: as the layer below says, and without that automatic. */
export const withInUse = (
  layer: Layer,
  below: Layer,
  areaId: string,
  ids: readonly string[] | null,
): Layer =>
  ids === null
    ? withOne(layer, "rooms", areaId, "in_use_by", undefined)
    : withList(layer, below, areaId, "in_use_by", ids);

/** The things that make a room light up without a choice: a sensor that sees somebody, lamps and media. */
export const automatic = (items: readonly Item[]): readonly string[] =>
  items
    .filter(({ kind }) => ["motion", "light", "light_group", "media"].includes(kind))
    .map(({ id }) => id);

/** What somebody can operate once it is chosen (contract 3.3a). Never by itself, whatever its name is. */
export const canBeControl = (item: Item): boolean => CAN_BE_CONTROL.test(domainKey(item.entity));

/** The things of the whole home that can be a control. Not what Home Assistant hides or keeps apart. */
export const controlsIn = (model: HomeModel): readonly Item[] =>
  Array.from(model.items.values()).filter(
    (item) => canBeControl(item) && !item.entity.hidden && item.entity.category === null,
  );

const CAN_BE_ON: readonly string[] = ["switch", "input_boolean", "fan", "light", "media_player"];

/** What can say that a room is in use: what can be on, and a sensor that sees somebody. */
export const canLightUp = (item: Item): boolean =>
  item.kind === "motion" || CAN_BE_ON.includes(domainKey(item.entity));
