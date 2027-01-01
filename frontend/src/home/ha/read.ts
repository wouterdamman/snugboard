// Reads the data of Home Assistant's `hass` object into the types of the snapshot. Everything in
// `hass` is hostile: a record that is not an object, an id that is not a text, a state that is not a
// text, an attribute map with `__proto__`. A broken record is left out and the others stay.
//
// An object that did not change keeps its identity (contract 1.2, section 1). Two layers do it:
// Home Assistant keeps the record objects of the registries and of unchanged states, so the same
// record gives the same result without a look inside. After a reconnect Home Assistant replaces
// every state object; then the content is compared, and an entity that is equal keeps its object.
import { cleanName, isEntityId } from "../text.ts";
import type {
  Area,
  Availability,
  Device,
  Entity,
  EntityCategory,
  EntityState,
  Floor,
} from "../types.ts";
import { MAX_REGISTRY_ID_LENGTH, MAX_STATE_LENGTH } from "./settings.ts";

type Raw = Readonly<Record<string, unknown>>;

export function isRaw(value: unknown): value is Raw {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function textOf(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

/** An id of a registry record: not empty and not absurdly long. */
function registryIdOf(value: unknown): string | null {
  return typeof value === "string" && value !== "" && value.length <= MAX_REGISTRY_ID_LENGTH
    ? value
    : null;
}

/** The same entries in the same order, compared by identity. */
function sameMap<V>(a: ReadonlyMap<string, V>, b: ReadonlyMap<string, V>): boolean {
  if (a.size !== b.size) return false;
  const left = a.entries();
  const right = b.entries();
  for (;;) {
    const x = left.next();
    const y = right.next();
    if (x.done || y.done) return true;
    if (x.value[0] !== y.value[0] || x.value[1] !== y.value[1]) return false;
  }
}

const MAX_COMPARE_DEPTH = 6;

/** Whether two attribute values hold the same data. Deeper than MAX_COMPARE_DEPTH counts as different. */
function sameValue(a: unknown, b: unknown, depth = 0): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (depth >= MAX_COMPARE_DEPTH) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((item, i) => sameValue(item, b[i], depth + 1));
  }
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  const other = b as Raw;
  const own = a as Raw;
  return keys.every(
    (key) =>
      Object.prototype.hasOwnProperty.call(other, key) &&
      sameValue(own[key], other[key], depth + 1),
  );
}

function sameState(a: EntityState | null, b: EntityState | null): boolean {
  if (a === null || b === null) return a === b;
  if (
    a.value !== b.value ||
    a.availability !== b.availability ||
    a.lastChanged !== b.lastChanged ||
    a.attributes.size !== b.attributes.size
  ) {
    return false;
  }
  for (const [key, value] of a.attributes) {
    if (!b.attributes.has(key) || !sameValue(value, b.attributes.get(key))) return false;
  }
  return true;
}

function sameEntity(a: Entity, b: Entity): boolean {
  return (
    a.id === b.id &&
    a.name === b.name &&
    a.deviceId === b.deviceId &&
    a.areaId === b.areaId &&
    a.hidden === b.hidden &&
    a.category === b.category &&
    a.registered === b.registered &&
    a.iconName === b.iconName &&
    a.platform === b.platform &&
    sameState(a.state, b.state)
  );
}

function availabilityOf(value: string): Availability {
  if (value === "unavailable") return "unavailable";
  if (value === "unknown") return "unknown";
  return "available";
}

/** The time of the last change in milliseconds, or 0 (very old) when the text is not a time. */
function timeOf(value: unknown): number {
  const time = typeof value === "string" ? Date.parse(value) : Number.NaN;
  return Number.isFinite(time) ? time : 0;
}

/** The state of one entity, or null when the record is broken: then the entity has no state. */
function stateOf(record: unknown): EntityState | null {
  if (!isRaw(record)) return null;
  const value = record.state;
  const attributes = record.attributes;
  if (typeof value !== "string" || value.length > MAX_STATE_LENGTH || !isRaw(attributes)) {
    return null;
  }
  const map = new Map<string, unknown>();
  for (const key of Object.keys(attributes)) map.set(key, attributes[key]);
  return {
    value,
    availability: availabilityOf(value),
    attributes: map,
    lastChanged: timeOf(record.last_changed),
  };
}

function categoryOf(value: unknown): EntityCategory | null {
  return value === "config" || value === "diagnostic" ? value : null;
}

function iconOf(registry: Raw | null, state: EntityState | null): string | null {
  const icon = textOf(registry?.icon) ?? textOf(state?.attributes.get("icon"));
  return icon !== null && icon.length <= 100 ? icon : null;
}

/**
 * The name to show: what the entity calls itself (`friendly_name`, which has the device in it), else
 * the name in the registry, else the name of the device, else the id.
 */
function nameOf(
  id: string,
  state: EntityState | null,
  registry: Raw | null,
  device: Device | undefined,
): string {
  return (
    cleanName(state?.attributes.get("friendly_name")) ??
    cleanName(registry?.name) ??
    device?.name ??
    id
  );
}

function entityOf(
  id: string,
  stateRecord: unknown,
  registryRecord: unknown,
  device: Device | undefined,
): Entity | null {
  const registry = isRaw(registryRecord) ? registryRecord : null;
  const state = stateOf(stateRecord);
  // An entity is the registry entry or the state or both. A broken state with no entry is left out.
  if (registry === null && state === null) return null;
  return {
    id,
    domain: id.slice(0, id.indexOf(".")),
    name: nameOf(id, state, registry, device),
    deviceId: registryIdOf(registry?.device_id),
    areaId: registryIdOf(registry?.area_id),
    hidden: registry?.hidden === true,
    // The sensors of the backups are technical, but Home Assistant gives them no category.
    category:
      registry?.platform === "backup" ? "diagnostic" : categoryOf(registry?.entity_category),
    registered: registry !== null,
    iconName: iconOf(registry, state),
    platform: textOf(registry?.platform),
    state,
  };
}

interface Cached {
  readonly stateRecord: unknown;
  readonly registryRecord: unknown;
  readonly device: Device | undefined;
  readonly entity: Entity | null;
}

/** What was read the last time, so that an unchanged entity keeps its object. */
export type EntityCache = Map<string, Cached>;

/**
 * The entities of the house: the registry order first, then the states that have no entry. An
 * entity with a state and no entry is `registered: false`. Disabled entities are in neither list.
 * Returns the same map object as `previous` when nothing changed.
 */
export function readEntities(
  states: Raw,
  registry: Raw,
  devices: ReadonlyMap<string, Device>,
  cache: EntityCache,
  previous: ReadonlyMap<string, Entity>,
): ReadonlyMap<string, Entity> {
  const next = new Map<string, Entity>();
  const seen = new Set<string>();
  const take = (id: string): void => {
    if (seen.has(id) || !isEntityId(id)) return;
    seen.add(id);
    const stateRecord = states[id];
    const registryRecord = registry[id];
    const deviceId = isRaw(registryRecord) ? registryIdOf(registryRecord.device_id) : null;
    const device = deviceId === null ? undefined : devices.get(deviceId);
    let known = cache.get(id);
    if (
      known === undefined ||
      known.stateRecord !== stateRecord ||
      known.registryRecord !== registryRecord ||
      known.device !== device
    ) {
      let entity: Entity | null = null;
      try {
        entity = entityOf(id, stateRecord, registryRecord, device);
      } catch {
        // A record that throws when it is read (a hostile getter) is a broken record.
      }
      // Equal content keeps the old object, also when Home Assistant replaced every state object.
      const before = known?.entity ?? null;
      if (before !== null && entity !== null && sameEntity(before, entity)) entity = before;
      known = { stateRecord, registryRecord, device, entity };
      cache.set(id, known);
    }
    if (known.entity !== null) next.set(id, known.entity);
  };
  for (const id of Object.keys(registry)) take(id);
  for (const id of Object.keys(states)) take(id);
  // Forget what is gone, so that the cache is never bigger than the house.
  if (cache.size > seen.size) {
    for (const id of Array.from(cache.keys())) if (!seen.has(id)) cache.delete(id);
  }
  return sameMap(next, previous) ? previous : next;
}

function sameDevice(a: Device, b: Device): boolean {
  return a.id === b.id && a.name === b.name && a.areaId === b.areaId;
}

function sameArea(a: Area, b: Area): boolean {
  return (
    a.id === b.id &&
    a.name === b.name &&
    a.floorId === b.floorId &&
    a.temperatureEntityId === b.temperatureEntityId &&
    a.humidityEntityId === b.humidityEntityId
  );
}

function sameFloor(a: Floor, b: Floor): boolean {
  return a.id === b.id && a.name === b.name && a.level === b.level;
}

function deviceOf(id: string, record: Raw): Device {
  return {
    id,
    name: cleanName(record.name_by_user) ?? cleanName(record.name),
    areaId: registryIdOf(record.area_id),
  };
}

function areaOf(id: string, record: Raw): Area {
  return {
    id,
    name: cleanName(record.name) ?? id,
    floorId: registryIdOf(record.floor_id),
    temperatureEntityId: textOf(record.temperature_entity_id),
    humidityEntityId: textOf(record.humidity_entity_id),
  };
}

function floorOf(id: string, record: Raw): Floor {
  const level = record.level;
  return {
    id,
    name: cleanName(record.name) ?? id,
    level: typeof level === "number" && Number.isFinite(level) ? level : null,
  };
}

/** The result per record object, so that the same record gives the same result. */
export type RecordCache<V> = WeakMap<object, V>;

function readRegistry<V>(
  raw: Raw,
  convert: (id: string, record: Raw) => V,
  same: (a: V, b: V) => boolean,
  cache: RecordCache<V>,
  previous: ReadonlyMap<string, V>,
): ReadonlyMap<string, V> {
  const next = new Map<string, V>();
  for (const key of Object.keys(raw)) {
    const record = raw[key];
    const id = registryIdOf(key);
    if (id === null || !isRaw(record)) continue;
    let value = cache.get(record);
    if (value === undefined) {
      try {
        value = convert(id, record);
      } catch {
        continue;
      }
      const before = previous.get(id);
      if (before !== undefined && same(before, value)) value = before;
      cache.set(record, value);
    }
    next.set(id, value);
  }
  return sameMap(next, previous) ? previous : next;
}

export const readDevices = (
  raw: Raw,
  cache: RecordCache<Device>,
  previous: ReadonlyMap<string, Device>,
) => readRegistry(raw, deviceOf, sameDevice, cache, previous);

export const readAreas = (
  raw: Raw,
  cache: RecordCache<Area>,
  previous: ReadonlyMap<string, Area>,
) => readRegistry(raw, areaOf, sameArea, cache, previous);

export const readFloors = (
  raw: Raw,
  cache: RecordCache<Floor>,
  previous: ReadonlyMap<string, Floor>,
) => readRegistry(raw, floorOf, sameFloor, cache, previous);
