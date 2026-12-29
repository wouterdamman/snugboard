// Proves the default demo house: its schema, the phase 1 types it covers, its names,
// its determinism, the shared source contract on it, and its history. Invented data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createManualClock, DEMO_START } from "../../../demo/clock.ts";
import { createDefaultHouse } from "../../../demo/houses/default.ts";
import { createDemoSource } from "../../../demo/source.ts";
import type { DemoHouse } from "../../../demo/types.ts";
import type {
  Availability,
  Entity,
  HistoryRequest,
  HistoryResult,
} from "../../../src/home/types.ts";
import { defineHomeSourceContract } from "./home-source-contract.ts";

const HOUR = 3_600_000;
/** A whole hour, so the demo clock and the history grid line up. */
const NOW = 1_800_000_000_000;

/** The exact entity names of the default house. Add a name here on purpose, never by accident. */
// Added for the fallback card: Sun, Weather, Hub update, Dryer cycle, Doorbell button, Router last restart.
const ENTITY_NAMES = [
  "Sun",
  "Weather",
  "Hub update",
  "Dryer cycle",
  "Doorbell button",
  "Router last restart",
  "Living room ceiling",
  "Ground floor lamps",
  "Kitchen counter",
  "Hall light",
  "Bedroom 1 lamp",
  "Bathroom light",
  "Garage light",
  "Garden lamp",
  "All lights",
  "Kitchen plug",
  "Spare socket",
  "Living room blinds",
  "Garage door",
  "Front door",
  "Bedroom 1 window",
  "Bedroom 2 window",
  "Hall motion",
  "Garage motion",
  "Hall smoke",
  "Kitchen carbon monoxide",
  "Bathroom water leak",
  "Living room temperature",
  "Living room humidity",
  "Kitchen temperature",
  "Bedroom 1 temperature",
  "Bedroom 1 humidity",
  "Bedroom 2 window battery",
  "Parent 1 phone battery",
  "Kitchen sensor signal",
  "Hall device uptime",
  "Garage counter",
  "Garden rain gauge",
  "Garden soil moisture",
  "Living room thermostat",
  "Living room TV",
  "Garden camera",
  "Front door lock",
  "Home alarm",
  "Good night",
  "Bathroom fan",
  "Robot vacuum",
  "Workshop lamp",
  "Workshop blind",
  "Side gate",
  "Workshop siren",
  "Garden tap",
  "Workshop thermostat",
  "Workshop speaker",
  "Side door lock",
  "Shed lock",
  "Workshop alarm",
  "Workshop robot",
  "Remote battery",
  "Workshop gas",
  "Workshop heat",
  "Washer program",
  "Cellar smoke",
  "Cellar water leak",
  "Cellar door",
  "Cellar door lock",
  "Parent 1",
  "Child 1",
];

const AREA_NAMES = [
  "Living room",
  "Kitchen",
  "Hall",
  "Bedroom 1",
  "Bedroom 2",
  "Bathroom",
  "Garage",
  "Garden",
];

const FLOOR_NAMES = ["Ground floor", "First floor", "Outside"];

const DEVICE_NAMES = [
  "Living room lights",
  "Living room blinds",
  "Thermostat",
  "Living room TV",
  "Living room climate sensor",
  "Kitchen climate sensor",
  "Kitchen plug",
  "Kitchen CO alarm",
  "Front door sensor",
  "Front door lock",
  "Alarm panel",
  "Robot vacuum",
  "Hall smoke alarm",
  "Hall motion sensor",
  "Bedroom 1 window sensor",
  "Bedroom 1 climate sensor",
  "Bedroom 1 lamp",
  "Bedroom 2 window sensor",
  "Bathroom fan",
  "Bathroom water sensor",
  "Garage door",
  "Garage motion sensor",
  "Garden camera",
  "Parent 1 phone",
];

/**
 * References the house leaves dangling on purpose, as "owner.field -> target".
 * The data layer must cope with them. Any other dangling reference fails the test.
 */
const PLANTED_DANGLING = ["light.garden_lamp.areaId -> garden-old"];

function attributeOf(entity: Entity, key: string): unknown {
  return entity.state?.attributes.get(key);
}

function expectedAvailability(value: string): Availability {
  if (value === "unavailable") return "unavailable";
  if (value === "unknown") return "unknown";
  return "available";
}

function isPlainValue(value: unknown): boolean {
  if (typeof value === "string" || typeof value === "boolean") return true;
  if (typeof value === "number") return Number.isFinite(value);
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function sorted(values: readonly string[]): string[] {
  return [...values].sort();
}

function withoutHistory(house: DemoHouse) {
  return {
    id: house.id,
    seed: house.seed,
    floors: house.floors,
    areas: house.areas,
    devices: house.devices,
    entities: house.entities,
  };
}

function dangling(house: DemoHouse): string[] {
  const floors = new Set(house.floors.map((floor) => floor.id));
  const areas = new Set(house.areas.map((area) => area.id));
  const devices = new Set(house.devices.map((device) => device.id));
  const entities = new Set(house.entities.map((entity) => entity.id));
  const found: string[] = [];
  const check = (owner: string, target: string | null, known: ReadonlySet<string>) => {
    if (target !== null && !known.has(target)) found.push(`${owner} -> ${target}`);
  };
  for (const area of house.areas) {
    check(`${area.id}.floorId`, area.floorId, floors);
    check(`${area.id}.temperatureEntityId`, area.temperatureEntityId, entities);
    check(`${area.id}.humidityEntityId`, area.humidityEntityId, entities);
  }
  for (const device of house.devices) check(`${device.id}.areaId`, device.areaId, areas);
  for (const entity of house.entities) {
    check(`${entity.id}.areaId`, entity.areaId, areas);
    check(`${entity.id}.deviceId`, entity.deviceId, devices);
  }
  return found;
}

function peakOf(result: HistoryResult): number {
  if (result.shape !== "numeric") assert.fail("expected a numeric result");
  let peak = Number.NEGATIVE_INFINITY;
  for (const bucket of result.buckets) peak = Math.max(peak, bucket.max);
  return peak;
}

function checkBuckets(result: HistoryResult, start: number, end: number): void {
  if (result.shape !== "numeric") assert.fail("expected a numeric result");
  let previousTo = start;
  for (const bucket of result.buckets) {
    assert.ok(bucket.from >= previousTo, "buckets are in order");
    assert.ok(bucket.from < bucket.to && bucket.to <= end && bucket.from >= start);
    assert.ok(bucket.count >= 1, "empty buckets are left out");
    assert.ok(bucket.min <= bucket.mean && bucket.mean <= bucket.max, "min <= mean <= max");
    previousTo = bucket.to;
  }
}

function checkSpans(result: HistoryResult, start: number, end: number): void {
  if (result.shape !== "spans") assert.fail("expected a spans result");
  let previousTo = start;
  for (const span of result.spans) {
    assert.ok(span.from >= previousTo, "spans are in order and do not overlap");
    assert.ok(span.from < span.to, "a span has a length");
    assert.ok(span.from >= start && span.to <= end, "spans stay inside the period");
    assert.equal(span.availability, "available");
    previousTo = span.to;
  }
}

test("default house: every entity has valid fields, a unique id and a matching domain", () => {
  const house = createDefaultHouse();
  const ids = new Set<string>();
  for (const entity of house.entities) {
    assert.match(entity.id, /^[a-z_]+\.[a-z0-9_]+$/, `id ${entity.id}`);
    assert.equal(ids.has(entity.id), false, `duplicate id ${entity.id}`);
    ids.add(entity.id);
    assert.equal(
      entity.domain,
      entity.id.slice(0, entity.id.indexOf(".")),
      `domain of ${entity.id}`,
    );
    assert.ok(entity.name.trim().length > 0, `name of ${entity.id}`);
    assert.ok(entity.category === null || entity.category === "diagnostic");
    assert.equal(typeof entity.hidden, "boolean");
    assert.equal(typeof entity.registered, "boolean");
    assert.ok(entity.iconName === null || /^mdi:[a-z0-9-]+$/.test(entity.iconName));
    if (entity.state !== null) {
      assert.equal(typeof entity.state.value, "string");
      assert.equal(entity.state.availability, expectedAvailability(entity.state.value));
      assert.ok(entity.state.attributes instanceof Map, `attributes of ${entity.id}`);
      for (const [key, value] of entity.state.attributes) {
        assert.match(key, /^[a-z_]+$/, `attribute key of ${entity.id}`);
        assert.ok(isPlainValue(value), `attribute ${key} of ${entity.id} is plain data`);
      }
    }
  }
  assert.equal(ids.size, house.entities.length);
});

test("default house: floors, areas and devices have unique ids and non-empty names", () => {
  const house = createDefaultHouse();
  for (const list of [house.floors, house.areas, house.devices]) {
    const ids = new Set(list.map((item) => item.id));
    assert.equal(ids.size, list.length);
  }
  for (const item of [...house.floors, ...house.areas, ...house.devices]) {
    assert.ok(item.id.length > 0);
  }
  for (const floor of house.floors) assert.ok(floor.name.trim().length > 0);
  for (const area of house.areas) assert.ok(area.name.trim().length > 0);
  for (const device of house.devices) assert.ok(device.name !== null && device.name.length > 0);
  assert.ok(house.floors.length >= 2, "two floors and more");
  assert.ok(house.areas.length >= 8, "about 8 areas");
});

test("default house: every reference resolves, except the planted dangling ones", () => {
  const house = createDefaultHouse();
  assert.ok(PLANTED_DANGLING.length <= 2, "at most two planted dangling references");
  assert.deepStrictEqual(dangling(house), PLANTED_DANGLING);
  const floorless = house.areas.filter((area) => area.floorId === null);
  assert.deepStrictEqual(
    floorless.map((area) => area.id),
    ["garage"],
    "one area without a floor",
  );
});

test("default house: every phase 1 type is present, by domain and device class", () => {
  const house = createDefaultHouse();
  const byDomain = (domain: string) => (entity: Entity) => entity.domain === domain;
  const byClass = (domain: string, deviceClass: string) => (entity: Entity) =>
    entity.domain === domain && attributeOf(entity, "device_class") === deviceClass;
  const required: readonly [string, (entity: Entity) => boolean][] = [
    ["lamp (light)", (e) => e.domain === "light" && !Array.isArray(attributeOf(e, "entity_id"))],
    [
      "lamp group (light with entity_id)",
      (e) => e.domain === "light" && Array.isArray(attributeOf(e, "entity_id")),
    ],
    ["switch", byDomain("switch")],
    ["blinds (cover, blind)", byClass("cover", "blind")],
    ["door contact", byClass("binary_sensor", "door")],
    ["window contact", byClass("binary_sensor", "window")],
    ["motion", byClass("binary_sensor", "motion")],
    ["temperature", byClass("sensor", "temperature")],
    ["humidity", byClass("sensor", "humidity")],
    ["climate", byDomain("climate")],
    ["media player", byDomain("media_player")],
    ["camera", byDomain("camera")],
    ["lock", byDomain("lock")],
    ["garage door (cover, garage)", byClass("cover", "garage")],
    ["alarm panel", byDomain("alarm_control_panel")],
    ["fan", byDomain("fan")],
    ["vacuum", byDomain("vacuum")],
    ["battery", byClass("sensor", "battery")],
    ["smoke", byClass("binary_sensor", "smoke")],
    ["carbon monoxide", byClass("binary_sensor", "carbon_monoxide")],
    ["water leak (moisture)", byClass("binary_sensor", "moisture")],
    ["old-style group", byDomain("group")],
  ];
  for (const [name, matches] of required) {
    assert.ok(house.entities.some(matches), `missing type: ${name}`);
  }
});

test("default house: the special cases are present", () => {
  const house = createDefaultHouse();
  const entities = house.entities;
  const areaOf = (entity: Entity) => {
    if (entity.areaId !== null) return entity.areaId;
    return house.devices.find((device) => device.id === entity.deviceId)?.areaId ?? null;
  };
  assert.ok(
    entities.some((e) => e.state?.availability === "unavailable"),
    "unavailable",
  );
  assert.ok(
    entities.some((e) => e.state?.availability === "unknown"),
    "unknown",
  );
  assert.ok(
    entities.some((e) => e.hidden),
    "hidden",
  );
  assert.ok(
    entities.some((e) => e.category === "diagnostic"),
    "diagnostic",
  );
  assert.ok(
    entities.some((e) => e.state === null),
    "no state",
  );
  assert.ok(
    entities.some((e) => !e.registered),
    "not registered",
  );
  assert.ok(
    entities.some((e) => e.areaId === null && e.deviceId !== null && areaOf(e) !== null),
    "an entity that follows its device to an area",
  );
  const oldGroup = entities.find((e) => e.id === "group.all_lights");
  assert.ok(oldGroup !== undefined, "old-style group");
  assert.ok(Array.isArray(attributeOf(oldGroup, "entity_id")), "old-style group members");
  const withUnit = house.areas.filter(
    (area) => area.temperatureEntityId !== null && area.humidityEntityId !== null,
  );
  assert.ok(withUnit.length >= 1, "an area with temperature and humidity sensors");
});

test("default house: two calls give deep-equal houses and the same history", () => {
  const first = createDefaultHouse();
  const second = createDefaultHouse();
  assert.deepStrictEqual(withoutHistory(first), withoutHistory(second));
  const request: HistoryRequest = {
    entityId: "sensor.living_room_temperature",
    start: NOW - 72 * HOUR,
    end: NOW,
    shape: "numeric",
    buckets: 48,
  };
  assert.deepStrictEqual(first.history(request, NOW), second.history(request, NOW));
});

test("default house: every name comes from the allowlist, and nothing else", () => {
  const house = createDefaultHouse();
  assert.equal(new Set(ENTITY_NAMES).size, ENTITY_NAMES.length, "the allowlist has no repeats");
  assert.deepStrictEqual(sorted(house.entities.map((e) => e.name)), sorted(ENTITY_NAMES));
  assert.deepStrictEqual(sorted(house.areas.map((a) => a.name)), sorted(AREA_NAMES));
  assert.deepStrictEqual(sorted(house.floors.map((f) => f.name)), sorted(FLOOR_NAMES));
  assert.deepStrictEqual(sorted(house.devices.map((d) => d.name ?? "")), sorted(DEVICE_NAMES));
});

defineHomeSourceContract("demo default house", () => {
  const clock = createManualClock(NOW);
  const source = createDemoSource(createDefaultHouse(), "normal", clock);
  return {
    source,
    async settle() {
      clock.advance(0);
      for (let i = 0; i < 10; i += 1) await Promise.resolve();
    },
    dropConnection() {
      source.dropConnection();
      return Promise.resolve();
    },
    restoreConnection() {
      source.restoreConnection();
      return Promise.resolve();
    },
    now: () => clock.now(),
    serverTime: () => DEMO_START + (clock.now() - NOW),
    targets: {
      routine: "light.living_room_ceiling",
      deliberate: "lock.front_door",
      numeric: "sensor.living_room_temperature",
      spans: "light.living_room_ceiling",
      group: "group.all_lights",
      garage: "cover.garage_door",
      alarm: "alarm_control_panel.home",
      scene: "scene.good_night",
    },
    dispose: () => source.dispose(),
  };
});

test("history: the same request gives the same answer, and past periods do not change later", () => {
  const house = createDefaultHouse();
  const request: HistoryRequest = {
    entityId: "sensor.bedroom_1_humidity",
    start: NOW - 24 * HOUR,
    end: NOW,
    shape: "numeric",
    buckets: 12,
  };
  const once = house.history(request, NOW);
  assert.deepStrictEqual(house.history(request, NOW), once);
  assert.deepStrictEqual(house.history(request, NOW + 10 * HOUR), once);
  const spans: HistoryRequest = {
    entityId: "light.living_room_ceiling",
    start: NOW - 24 * HOUR,
    end: NOW,
    shape: "spans",
  };
  assert.deepStrictEqual(house.history(spans, NOW), house.history(spans, NOW));
});

test("history: a longer period never has a lower peak than a shorter one inside it", () => {
  const house = createDefaultHouse();
  for (const entityId of [
    "sensor.living_room_temperature",
    "sensor.living_room_humidity",
    "sensor.bedroom_1_temperature",
  ]) {
    const short = house.history(
      { entityId, start: NOW - 6 * HOUR, end: NOW, shape: "numeric", buckets: 24 },
      NOW,
    );
    const mid = house.history(
      { entityId, start: NOW - 5 * HOUR - 17 * 60_000, end: NOW, shape: "numeric", buckets: 7 },
      NOW,
    );
    const long = house.history(
      { entityId, start: NOW - 72 * HOUR, end: NOW, shape: "numeric", buckets: 48 },
      NOW,
    );
    checkBuckets(short, NOW - 6 * HOUR, NOW);
    checkBuckets(mid, NOW - 5 * HOUR - 17 * 60_000, NOW);
    checkBuckets(long, NOW - 72 * HOUR, NOW);
    assert.ok(peakOf(mid) <= peakOf(long), `${entityId}: mid peak <= long peak`);
    assert.ok(peakOf(short) <= peakOf(long), `${entityId}: short peak <= long peak`);
  }
});

test("history: spans are in order and inside the period, also for an unaligned start", () => {
  const house = createDefaultHouse();
  const start = NOW - 72 * HOUR + 1234;
  const result = house.history(
    { entityId: "light.living_room_ceiling", start, end: NOW, shape: "spans" },
    NOW,
  );
  checkSpans(result, start, NOW);
  if (result.shape !== "spans") assert.fail("expected spans");
  assert.ok(result.spans.length > 0, "spans exist");
  for (let i = 1; i < result.spans.length; i += 1) {
    const previous = result.spans[i - 1] as (typeof result.spans)[number];
    const current = result.spans[i] as (typeof result.spans)[number];
    assert.notEqual(current.value, previous.value, "equal neighbours are merged");
  }
});

test("history: buckets are clamped to 1..500, and the default is 24", () => {
  const house = createDefaultHouse();
  const base = {
    entityId: "sensor.kitchen_temperature",
    start: NOW - 72 * HOUR,
    end: NOW,
    shape: "numeric" as const,
  };
  const none = house.history({ ...base }, NOW);
  if (none.shape !== "numeric") assert.fail("expected numeric");
  assert.ok(none.buckets.length <= 24, "the default is 24 buckets");
  const zero = house.history({ ...base, buckets: 0 }, NOW);
  if (zero.shape !== "numeric") assert.fail("expected numeric");
  assert.equal(zero.buckets.length, 1, "0 is clamped to 1");
  const huge = house.history({ ...base, buckets: 100_000 }, NOW);
  checkBuckets(huge, NOW - 72 * HOUR, NOW);
  if (huge.shape !== "numeric") assert.fail("expected numeric");
  assert.ok(huge.buckets.length <= 500, "at most 500 buckets");
  assert.ok(huge.buckets.every((bucket) => bucket.count >= 1));
});

test("history: an unknown entity gives an empty result, never a throw", () => {
  const house = createDefaultHouse();
  for (const entityId of ["light.does_not_exist", "__proto__", "constructor"]) {
    const result = house.history({ entityId, start: NOW - HOUR, end: NOW, shape: "spans" }, NOW);
    assert.deepStrictEqual(result, {
      shape: "spans",
      entityId,
      start: NOW - HOUR,
      end: NOW,
      spans: [],
    });
  }
});
