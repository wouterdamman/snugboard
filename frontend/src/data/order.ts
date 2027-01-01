// The order of the things of a room (contract 1.9, section 5): what needs attention first, then what
// people use, then what only tells something. Pure; judges by kind and state, never by a name.
import type { ItemKind } from "./kinds.ts";
import { type SecurityLevel, securityItems, securityLevel } from "./security.ts";
import type { HomeModel, Item } from "./types.ts";

export const GROUPS = [
  "attention",
  "lights",
  "climate",
  "covers",
  "media",
  "entries",
  "devices",
  "readings",
] as const;
export type GroupName = (typeof GROUPS)[number];

export interface Group {
  readonly name: GroupName;
  readonly items: readonly Item[];
}

const GROUP_OF: Readonly<Record<ItemKind, GroupName>> = {
  light_group: "lights",
  light: "lights",
  climate: "climate",
  fan: "climate",
  cover: "covers",
  media: "media",
  camera: "media",
  lock: "entries",
  alarm_panel: "entries",
  garage_door: "entries",
  gate: "entries",
  door: "entries",
  window: "entries",
  smoke: "entries",
  co: "entries",
  gas: "entries",
  heat: "entries",
  water_leak: "entries",
  siren: "entries",
  valve: "entries",
  switch: "devices",
  vacuum: "devices",
  control: "devices",
  other: "devices",
  temperature: "readings",
  humidity: "readings",
  motion: "readings",
  battery: "readings",
};

/** Measurements of a class without a kind of its own: a number is a measurement, not a device. */
function groupOf(item: Item): GroupName {
  return item.kind === "other" && item.entity.domain === "sensor"
    ? "readings"
    : GROUP_OF[item.kind];
}

/** Within a group by kind, and in the order of the model within a kind. */
const KIND_ORDER = Object.keys(GROUP_OF);

/** The items of these kinds: in the order of the kinds, and as they were within a kind. */
export function ofKinds(items: readonly Item[], kinds: readonly string[]): Item[] {
  const out: Item[] = [];
  for (const kind of kinds) for (const item of items) if (item.kind === kind) out.push(item);
  return out;
}

/** These first, in this order; the rest as it was (decision 0030). */
export function inOwnOrder(items: readonly Item[], order: readonly string[]): readonly Item[] {
  if (order.length === 0) return items;
  const byId = new Map(items.map((item) => [item.id, item]));
  const first = new Set<Item>();
  for (const id of order) {
    const item = byId.get(id);
    if (item !== undefined) first.add(item);
  }
  return [...Array.from(first), ...items.filter((item) => !first.has(item))];
}

const settingsOf = (model: HomeModel, areaId: string | null) =>
  areaId === null ? undefined : model.snapshot.settings?.rooms.get(areaId);

/** The ids that somebody put first in a room. */
export const orderOf = (model: HomeModel, areaId: string | null): readonly string[] =>
  settingsOf(model, areaId)?.order ?? [];

/**
 * What the page of a room shows from elsewhere (contract 2.5a). It stays in its own room as well, and
 * what is hidden is hidden here too.
 */
export function extrasOf(model: HomeModel, areaId: string | null): readonly Item[] {
  const hidden = model.snapshot.settings?.hiddenItems;
  return Array.from(new Set(settingsOf(model, areaId)?.extra ?? []))
    .map((id) => model.items.get(id))
    .filter(
      (item): item is Item =>
        item !== undefined && item.roomId !== areaId && hidden?.has(item.id) !== true,
    );
}

/**
 * The things of a room, or with null the things without a room, in groups. A hidden or diagnostic
 * safety item is there only when it needs attention. `calm`: nothing goes to "Needs attention", for who
 * changes the order.
 */
export function groupsOf(model: HomeModel, areaId: string | null, calm = false): readonly Group[] {
  const room = areaId === null ? undefined : model.rooms.get(areaId);
  if (areaId !== null && room === undefined) return [];
  const extras = extrasOf(model, areaId);
  const visible = [...(room?.items ?? model.unassigned), ...extras];
  const watched = new Set(
    calm
      ? []
      : securityItems(model).filter((item) => item.roomId === areaId || extras.includes(item)),
  );
  // Old data is said on top of the page. It does not make every calm thing "need attention".
  const at = (level: SecurityLevel) =>
    Array.from(new Set([...visible, ...watched])).filter(
      (item) => watched.has(item) && securityLevel(item, true) === level,
    );
  const hot = new Set([...at("alarm"), ...at("open"), ...at("silent")]);
  const lists = new Map<GroupName, Item[]>([["attention", Array.from(hot)]]);
  // Not a sort: Chrome 67 mixes up equal things when it sorts, and here most are equal.
  for (const item of ofKinds(visible, KIND_ORDER)) {
    if (hot.has(item)) continue;
    const name = groupOf(item);
    const list = lists.get(name);
    if (list) list.push(item);
    else lists.set(name, [item]);
  }
  const order = orderOf(model, areaId);
  return GROUPS.map((name) => {
    const items = lists.get(name) ?? [];
    // What needs attention has the worst first, whatever somebody chose.
    return { name, items: name === "attention" ? items : inOwnOrder(items, order) };
  }).filter((group) => group.items.length > 0);
}

/**
 * Keeps things in their place while a person looks at them. The groups are made again when a thing
 * is added or removed, when an alarm starts or ends, and after `again()` (nobody touched the page
 * for a while); any other change only changes the card.
 */
export class SteadyGroups {
  private key = "";
  private places: readonly { readonly name: GroupName; readonly ids: readonly string[] }[] = [];

  /** The next call makes the groups again. */
  again(): void {
    this.key = "";
  }

  of(model: HomeModel, areaId: string | null): readonly Group[] {
    const fresh = groupsOf(model, areaId);
    const all = new Map<string, Item>();
    for (const { items } of fresh) for (const item of items) all.set(item.id, item);
    const alarms = (fresh.find((group) => group.name === "attention")?.items ?? [])
      .filter((item) => securityLevel(item, true) === "alarm")
      .map((item) => item.id);
    const key = JSON.stringify([
      areaId,
      orderOf(model, areaId),
      Array.from(all.keys()).sort(),
      alarms.sort(),
    ]);
    if (key !== this.key) {
      this.key = key;
      this.places = fresh.map(({ name, items }) => ({ name, ids: items.map((item) => item.id) }));
      return fresh;
    }
    return this.places.map(({ name, ids }) => ({
      name,
      items: ids.map((id) => all.get(id)).filter((item): item is Item => item !== undefined),
    }));
  }
}
