// Sorts a snapshot into floors, rooms and typed items. Pure: no page, no Lit. Every name and state
// in the snapshot is hostile input, and an item that did not change keeps its object, so a card
// that compares `===` redraws only what changed (docs/contracts/1.2-data-layer.md, section 2).
import { domainOf, requiresDeliberateAction } from "../home/deliberate.ts";
import { cleanName } from "../home/text.ts";
import type { Area, Entity, Floor, HomeSettings, HomeSnapshot, Safety } from "../home/types.ts";
import { membersOf } from "./groups.ts";
import { CAN_BE_CONTROL, domainKey, kindOf, NOT_A_ROOM_DOMAINS, UNUSED_DOMAINS } from "./kinds.ts";
import { roomReading } from "./room-reading.ts";
import { isWatched } from "./security.ts";
import type { FloorGroup, HomeModel, Item, Report, Room, RoomReading } from "./types.ts";

function reportOf(entity: Entity): Report {
  if (entity.state === null) return "missing";
  if (entity.state.availability === "available") return "live";
  if (entity.state.availability === "unknown" && UNUSED_DOMAINS.has(domainKey(entity)))
    return "unused";
  return "silent";
}

/**
 * The room of an entity: its own area, else the area of its device. An area that does not exist
 * counts as no area, and the entity's own area is not replaced by the device's when it dangles.
 */
function roomOf(snapshot: HomeSnapshot, entity: Entity): string | null {
  let areaId = entity.areaId;
  if (areaId === null && entity.deviceId !== null) {
    areaId = snapshot.devices.get(entity.deviceId)?.areaId ?? null;
  }
  return areaId !== null && snapshot.areas.has(areaId) ? areaId : null;
}

function sameList<T>(a: readonly T[], b: readonly T[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) return false;
  return true;
}

function sameItem(a: Item, b: Item): boolean {
  return (
    a.entity === b.entity &&
    a.kind === b.kind &&
    a.name === b.name &&
    a.roomId === b.roomId &&
    a.deliberate === b.deliberate &&
    a.report === b.report &&
    a.watch === b.watch &&
    sameList(a.members, b.members)
  );
}

/**
 * Whether the deliberate rule may depend on other entities: it reads the members of whatever has
 * an attribute `entity_id`. Every other entity is judged by itself, so while it is unchanged its
 * item cannot change either.
 */
function listsMembers(entity: Entity): boolean {
  return entity.state?.attributes.has("entity_id") === true;
}

/** What the safety settings say about a thing. A sensor that must be there wins from being off the page. */
function watchOf(id: string, kind: Item["kind"], report: Report, safety: Safety): Item["watch"] {
  if (report !== "live" && safety.expected.has(id)) return "must";
  const inside = (kind === "door" || kind === "window") && safety.inside.has(id);
  return inside || safety.notWatched.has(id) ? "less" : undefined;
}

/** A thing that has to be there and that Home Assistant does not know any more. Its id is all there is. */
const gone = (id: string): Entity => ({
  id,
  domain: domainOf(id),
  name: id,
  deviceId: null,
  areaId: null,
  hidden: false,
  category: null,
  registered: false,
  iconName: null,
  state: null,
});

function itemOf(
  entity: Entity,
  roomId: string | null,
  lookup: (id: string) => Entity | undefined,
  settings: HomeSettings | undefined,
  before: Item | undefined,
  /** The settings are those of `before`. */
  sameSettings: boolean,
): Item {
  if (
    sameSettings &&
    before !== undefined &&
    before.entity === entity &&
    before.roomId === roomId &&
    !listsMembers(entity)
  ) {
    return before;
  }
  const safety = settings?.safety;
  const kind =
    settings?.controls.has(entity.id) && CAN_BE_CONTROL.test(domainKey(entity))
      ? "control"
      : kindOf(entity);
  const report = reportOf(entity);
  const next: Item = {
    id: entity.id,
    kind,
    entity,
    name: cleanName(settings?.itemNames.get(entity.id)) ?? cleanName(entity.name) ?? entity.id,
    roomId,
    deliberate: requiresDeliberateAction(entity, lookup, safety),
    members: membersOf(entity),
    report,
    watch: safety ? watchOf(entity.id, kind, report, safety) : undefined,
  };
  return before !== undefined && sameItem(before, next) ? before : next;
}

interface Bucket {
  readonly items: Item[];
  readonly safety: Item[];
}

const sameReading = (a: RoomReading, b: RoomReading) => a.item === b.item && a.from === b.from;

function roomFor(
  area: Area,
  snapshot: HomeSnapshot,
  items: ReadonlyMap<string, Item>,
  bucket: Bucket | undefined,
  before: Room | undefined,
): Room {
  const own = snapshot.settings?.rooms.get(area.id)?.name;
  const name = cleanName(own) ?? cleanName(area.name) ?? area.id;
  const floorId = area.floorId !== null && snapshot.floors.has(area.floorId) ? area.floorId : null;
  const roomItems = bucket?.items ?? [];
  const safety = bucket?.safety ?? [];
  const temperature = roomReading("temperature", area.temperatureEntityId, items, roomItems);
  const humidity = roomReading("humidity", area.humidityEntityId, items, roomItems);
  if (
    before !== undefined &&
    before.name === name &&
    before.floorId === floorId &&
    sameReading(before.temperature, temperature) &&
    sameReading(before.humidity, humidity) &&
    sameList(before.items, roomItems) &&
    sameList(before.safety, safety)
  ) {
    return before;
  }
  return { id: area.id, name, floorId, items: roomItems, safety, temperature, humidity };
}

/** Floors by level, a floor without a level after those that have one, the registry order on a tie. */
function floorGroups(snapshot: HomeSnapshot, rooms: ReadonlyMap<string, Room>): FloorGroup[] {
  const ordered: { floor: Floor; index: number }[] = [];
  snapshot.floors.forEach((floor) => {
    ordered.push({ floor, index: ordered.length });
  });
  const levelOf = (floor: Floor) =>
    typeof floor.level === "number" && Number.isFinite(floor.level) ? floor.level : null;
  // Array.prototype.sort is not stable before Chrome 70, so the index breaks every tie.
  ordered.sort((a, b) => {
    const x = levelOf(a.floor);
    const y = levelOf(b.floor);
    if (x !== y) {
      if (x === null) return 1;
      if (y === null) return -1;
      return x - y;
    }
    return a.index - b.index;
  });
  // What people put first, then the rest as Home Assistant has it, without what they hid.
  const shown = new Set<string>();
  for (const id of snapshot.settings?.roomsOrder ?? []) if (rooms.has(id)) shown.add(id);
  rooms.forEach((_, id) => {
    shown.add(id);
  });
  snapshot.settings?.hiddenRooms.forEach((id) => {
    shown.delete(id);
  });
  const byFloor = new Map<string | null, string[]>();
  shown.forEach((id) => {
    const room = rooms.get(id);
    if (room === undefined) return;
    const list = byFloor.get(room.floorId);
    if (list === undefined) byFloor.set(room.floorId, [room.id]);
    else list.push(room.id);
  });
  const groups: FloorGroup[] = ordered.map(({ floor }) => ({
    id: floor.id,
    name: cleanName(floor.name) ?? floor.id,
    roomIds: byFloor.get(floor.id) ?? [],
  }));
  const loose = byFloor.get(null);
  if (loose !== undefined) groups.push({ id: null, name: "", roomIds: loose });
  return groups;
}

/**
 * The model of a snapshot. Give the model of an earlier snapshot as `previous` and every item and
 * room that did not change comes back as the same object.
 */
export function buildHome(snapshot: HomeSnapshot, previous?: HomeModel): HomeModel {
  const lookup = (id: string) => snapshot.entities.get(id);
  const items = new Map<string, Item>();
  const buckets = new Map<string, Bucket>();
  const unassigned: Item[] = [];
  const safety: Item[] = [];
  const { settings } = snapshot;
  const same = settings === previous?.snapshot.settings;
  const add = (entity: Entity, id: string) => {
    const roomId = roomOf(snapshot, entity);
    const item = itemOf(entity, roomId, lookup, settings, previous?.items.get(id), same);
    items.set(id, item);
    const visible =
      !entity.hidden && entity.category === null && settings?.hiddenItems.has(id) !== true;
    const isSafety = isWatched(item);
    if (isSafety) safety.push(item);
    if (roomId === null) {
      // The page No room is for what a person looks for in a room, and never hides what security shows.
      if (visible && (!NOT_A_ROOM_DOMAINS.has(domainKey(entity)) || isSafety))
        unassigned.push(item);
      return;
    }
    let bucket = buckets.get(roomId);
    if (bucket === undefined) {
      bucket = { items: [], safety: [] };
      buckets.set(roomId, bucket);
    }
    if (visible) bucket.items.push(item);
    if (isSafety) bucket.safety.push(item);
  };
  snapshot.entities.forEach(add);
  if (snapshot.freshness !== "loading")
    settings?.safety?.expected.forEach((id) => {
      if (!snapshot.entities.has(id)) add(gone(id), id);
    });
  const rooms = new Map<string, Room>();
  snapshot.areas.forEach((area, id) => {
    rooms.set(id, roomFor(area, snapshot, items, buckets.get(id), previous?.rooms.get(id)));
  });
  return { snapshot, floors: floorGroups(snapshot, rooms), rooms, items, unassigned, safety };
}
