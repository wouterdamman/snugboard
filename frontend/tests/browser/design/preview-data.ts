// Fixed sample data for the sample tile: the invented default house, with a few entities changed
// so that every state of a tile can be shown. Used by the unit tests and by the browser tests.
import { createDefaultHouse } from "../../../demo/houses/default.ts";
import type { Area, Entity, HomeSnapshot } from "../../../src/home/types.ts";

export interface Scene {
  readonly id: string;
  readonly areaId: string;
  readonly home: HomeSnapshot;
}

const NOW = Date.UTC(2026, 11, 28, 12, 0, 0);

function withState(entity: Entity, value: string): Entity {
  if (entity.state === null) return entity;
  const availability =
    value === "unavailable" ? "unavailable" : value === "unknown" ? "unknown" : "available";
  return { ...entity, state: { ...entity.state, value, availability } };
}

export interface Options {
  readonly connection?: HomeSnapshot["connection"];
  readonly freshness?: HomeSnapshot["freshness"];
  /** Entity id to new raw state. */
  readonly states?: Readonly<Record<string, string>>;
  /** Entities of this area all get this state. */
  readonly areaState?: { readonly areaId: string; readonly value: string };
  readonly extraAreas?: readonly Area[];
  /** Entities that get `hidden: true`. */
  readonly hidden?: readonly string[];
  readonly renameArea?: { readonly areaId: string; readonly name: string };
}

export function snapshotOf(options: Options = {}): HomeSnapshot {
  const house = createDefaultHouse();
  const devices = new Map(house.devices.map((d) => [d.id, d]));
  const entities = new Map<string, Entity>();
  for (const entity of house.entities) {
    let next = entity;
    const forced = options.states?.[entity.id];
    if (forced !== undefined) next = withState(next, forced);
    if (options.areaState !== undefined) {
      const area = entity.areaId ?? (entity.deviceId ? devices.get(entity.deviceId)?.areaId : null);
      if (area === options.areaState.areaId) next = withState(next, options.areaState.value);
    }
    if (options.hidden?.includes(next.id)) next = { ...next, hidden: true };
    entities.set(next.id, next);
  }
  const areas = new Map<string, Area>();
  for (const area of [...house.areas, ...(options.extraAreas ?? [])]) {
    areas.set(
      area.id,
      options.renameArea?.areaId === area.id ? { ...area, name: options.renameArea.name } : area,
    );
  }
  const freshness = options.freshness ?? "live";
  return {
    revision: 1,
    connection: options.connection ?? "connected",
    freshness,
    staleSince: freshness === "stale" ? NOW - 600_000 : null,
    floors: new Map(house.floors.map((f) => [f.id, f])),
    areas,
    devices,
    entities,
  };
}

const spare: Area = {
  id: "spare-room",
  name: "Spare room",
  floorId: "first",
  temperatureEntityId: null,
  humidityEntityId: null,
};

/** One scene per state, plus the cases around them. Names and ids are invented. */
export function scenes(): readonly Scene[] {
  return [
    {
      id: "on",
      areaId: "living-room",
      home: snapshotOf({ states: { "light.living_room_ceiling": "on" } }),
    },
    {
      id: "off",
      areaId: "kitchen",
      home: snapshotOf({ states: { "light.kitchen_counter": "off" } }),
    },
    {
      id: "attention",
      areaId: "bedroom-1",
      home: snapshotOf({
        states: { "binary_sensor.bedroom_1_window": "on", "light.bedroom_1": "off" },
      }),
    },
    {
      id: "alarm",
      areaId: "hall",
      home: snapshotOf({ states: { "binary_sensor.hall_smoke": "on" } }),
    },
    {
      id: "unavailable",
      areaId: "garage",
      home: snapshotOf({ areaState: { areaId: "garage", value: "unavailable" } }),
    },
    { id: "loading", areaId: "living-room", home: snapshotOf({ freshness: "loading" }) },
    { id: "empty", areaId: "spare-room", home: snapshotOf({ extraAreas: [spare] }) },
    {
      id: "stale",
      areaId: "living-room",
      home: snapshotOf({ freshness: "stale", states: { "light.living_room_ceiling": "on" } }),
    },
    {
      id: "offline",
      areaId: "living-room",
      home: snapshotOf({ connection: "offline", freshness: "stale" }),
    },
    {
      id: "hostile",
      areaId: "kitchen",
      home: snapshotOf({
        renameArea: {
          areaId: "kitchen",
          name: '<img src=x onerror="document.title=1"> \u05e9\u05dc\u05d5\u05dd very-long-name-without-a-break-very-long-name-without-a-break-very-long-name',
        },
      }),
    },
  ];
}
