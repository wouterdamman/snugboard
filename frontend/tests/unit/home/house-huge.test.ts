// Proves the huge demo house: 2,000 entities, its schema and counts, references,
// determinism (with a recorded hash), the shared source contract on it, and the
// speed of a change. Timings are printed and only bounded, never compared closely.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createManualClock, DEMO_START } from "../../../demo/clock.ts";
import { createHugeHouse } from "../../../demo/houses/huge.ts";
import { createDemoSource } from "../../../demo/source.ts";
import type { DemoHouse } from "../../../demo/types.ts";
import type {
  Availability,
  Entity,
  HistoryRequest,
  HomeSnapshot,
} from "../../../src/home/types.ts";
import { defineHomeSourceContract, type HarnessTargets } from "./home-source-contract.ts";

const HOUR = 3_600_000;
/** A whole hour, so the demo clock and the history grid line up. */
const NOW = 1_800_000_000_000;
const DEFAULT_SEED = 2000;
/** FNV-1a (32 bit) of the serialized house without its history. Recorded once, must not change. */
const EXPECTED_HASH = "fac15a99";
const BOUND_MS = 2000;
const CHANGES = 200;

/** Entities per domain. A change here is a change of the house, so it is written out again. */
const EXPECTED_DOMAINS: Readonly<Record<string, number>> = {
  light: 460,
  switch: 220,
  sensor: 616,
  binary_sensor: 360,
  cover: 120,
  climate: 40,
  lock: 30,
  alarm_control_panel: 4,
  media_player: 40,
  camera: 30,
  fan: 60,
  vacuum: 10,
  group: 6,
  scene: 4,
};

function fnv(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

/** Everything but the history, with Maps turned into sorted entry arrays. */
function serialize(house: DemoHouse): string {
  const plain = {
    id: house.id,
    seed: house.seed,
    floors: house.floors,
    areas: house.areas,
    devices: house.devices,
    entities: house.entities,
  };
  return JSON.stringify(plain, (_key, value: unknown) => {
    if (value instanceof Map) {
      return Array.from(value.entries()).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    }
    return value;
  });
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

function attributeOf(entity: Entity, key: string): unknown {
  return entity.state?.attributes.get(key);
}

function available(entity: Entity): boolean {
  return entity.state !== null && entity.state.availability === "available";
}

/** The first entity that matches. A house without one is a broken house, so this throws. */
function firstWhere(
  house: DemoHouse,
  description: string,
  matches: (e: Entity) => boolean,
): Entity {
  const found = house.entities.find(matches);
  if (found === undefined) assert.fail(`no entity for ${description}`);
  return found;
}

function targetsOf(house: DemoHouse): HarnessTargets {
  const onOffLight = firstWhere(
    house,
    "a light that is on or off",
    (e) =>
      e.domain === "light" && available(e) && (e.state?.value === "on" || e.state?.value === "off"),
  );
  const lock = firstWhere(
    house,
    "an available lock",
    (e) =>
      e.domain === "lock" &&
      available(e) &&
      (e.state?.value === "locked" || e.state?.value === "unlocked"),
  );
  const sensor = firstWhere(
    house,
    "an available temperature sensor",
    (e) =>
      e.domain === "sensor" && available(e) && attributeOf(e, "device_class") === "temperature",
  );
  const group = firstWhere(house, "a group", (e) => e.domain === "group");
  const garage = firstWhere(
    house,
    "an available garage door",
    (e) =>
      e.domain === "cover" &&
      available(e) &&
      attributeOf(e, "device_class") === "garage" &&
      (e.state?.value === "open" || e.state?.value === "closed"),
  );
  const alarm = firstWhere(
    house,
    "an available alarm panel",
    (e) => e.domain === "alarm_control_panel" && available(e),
  );
  const scene = firstWhere(house, "a scene", (e) => e.domain === "scene");
  return {
    routine: onOffLight.id,
    deliberate: lock.id,
    numeric: sensor.id,
    spans: onOffLight.id,
    group: group.id,
    garage: garage.id,
    alarm: alarm.id,
    scene: scene.id,
  };
}

const HOUSE = createHugeHouse();
const TARGETS = targetsOf(HOUSE);

async function settle(): Promise<void> {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[middle] ?? 0;
  return ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

test("huge house: exactly 2,000 entities with unique ids, matching domains and names", () => {
  assert.equal(HOUSE.id, "huge");
  assert.equal(HOUSE.seed, DEFAULT_SEED);
  assert.equal(HOUSE.entities.length, 2000);
  const ids = new Set<string>();
  for (const entity of HOUSE.entities) {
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
  assert.equal(ids.size, 2000);
  const names = new Set(HOUSE.entities.map((entity) => entity.name));
  assert.equal(names.size, 2000, "generated names are unique");
});

test("huge house: 6 floors, 60 areas, 300 devices, and the planned count per domain", () => {
  assert.equal(HOUSE.floors.length, 6);
  assert.equal(HOUSE.areas.length, 60);
  assert.equal(HOUSE.devices.length, 300);
  for (const list of [HOUSE.floors, HOUSE.areas, HOUSE.devices]) {
    assert.equal(new Set(list.map((item) => item.id)).size, list.length, "unique ids");
  }
  for (const item of [...HOUSE.floors, ...HOUSE.areas, ...HOUSE.devices]) {
    assert.ok(item.id.length > 0);
  }
  for (const floor of HOUSE.floors) assert.ok(floor.name.trim().length > 0);
  for (const area of HOUSE.areas) assert.match(area.name, /^Room \d+$/);
  for (const device of HOUSE.devices) assert.ok(device.name !== null && device.name.length > 0);
  const perDomain = new Map<string, number>();
  for (const entity of HOUSE.entities) {
    perDomain.set(entity.domain, (perDomain.get(entity.domain) ?? 0) + 1);
  }
  assert.deepStrictEqual(Object.fromEntries(perDomain), EXPECTED_DOMAINS);
});

test("huge house: every reference resolves, none is planted dangling", () => {
  assert.deepStrictEqual(dangling(HOUSE), []);
});

test("huge house: the required types and special states are present", () => {
  const has = (predicate: (e: Entity) => boolean) => HOUSE.entities.some(predicate);
  assert.ok(
    has((e) => e.domain === "light" && attributeOf(e, "brightness") !== undefined),
    "lamp",
  );
  assert.ok(
    has((e) => e.domain === "group" && Array.isArray(attributeOf(e, "entity_id"))),
    "group",
  );
  assert.ok(
    has((e) => e.domain === "lock" && available(e)),
    "lock",
  );
  assert.ok(
    has((e) => e.domain === "alarm_control_panel" && available(e)),
    "alarm panel",
  );
  assert.ok(
    has((e) => e.domain === "cover" && attributeOf(e, "device_class") === "garage"),
    "garage cover",
  );
  assert.ok(
    has((e) => e.domain === "sensor" && attributeOf(e, "device_class") === "temperature"),
    "numeric sensor",
  );
  assert.ok(
    has((e) => e.state?.availability === "unavailable"),
    "unavailable",
  );
  assert.ok(
    has((e) => e.state?.availability === "unknown"),
    "unknown",
  );
  assert.ok(
    has((e) => e.state === null),
    "no state",
  );
  assert.ok(
    has((e) => e.hidden),
    "hidden",
  );
  assert.ok(
    has((e) => e.category === "diagnostic"),
    "diagnostic",
  );
  assert.ok(
    has((e) => !e.registered),
    "not registered",
  );
});

test("huge house: the same seed gives the same serialization, a different seed differs", () => {
  const first = serialize(createHugeHouse());
  assert.equal(serialize(createHugeHouse(DEFAULT_SEED)), first, "same seed, same house");
  assert.notEqual(serialize(createHugeHouse(DEFAULT_SEED + 1)), first, "other seed, other house");
  const request: HistoryRequest = {
    entityId: TARGETS.numeric,
    start: NOW - 72 * HOUR,
    end: NOW,
    shape: "numeric",
    buckets: 48,
  };
  assert.deepStrictEqual(
    createHugeHouse().history(request, NOW),
    createHugeHouse().history(request, NOW),
    "same seed, same history",
  );
});

test("huge house: the default seed gives the recorded hash", () => {
  assert.equal(fnv(serialize(createHugeHouse())), EXPECTED_HASH);
});

defineHomeSourceContract("demo huge house", () => {
  const clock = createManualClock(NOW);
  const source = createDemoSource(createHugeHouse(), "normal", clock);
  return {
    source,
    async settle() {
      clock.advance(0);
      await settle();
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
    targets: TARGETS,
    dispose: () => source.dispose(),
  };
});

test("huge house: timings of the house, the first snapshot and one change (printed, bounded)", async () => {
  const createRuns: number[] = [];
  for (let i = 0; i < 5; i += 1) {
    const start = performance.now();
    createHugeHouse();
    createRuns.push(performance.now() - start);
  }

  const house = createHugeHouse();
  const clock = createManualClock(NOW);
  const sourceStart = performance.now();
  const source = createDemoSource(house, "normal", clock);
  const sourceMs = performance.now() - sourceStart;

  let latest: HomeSnapshot | undefined;
  source.subscribe((home) => {
    latest = home;
  });
  const firstStart = performance.now();
  clock.advance(0);
  const firstSnapshotMs = performance.now() - firstStart;
  await settle();
  assert.ok(latest !== undefined && latest.freshness === "live", "first live snapshot");

  // Identity: one change, and every other entity object is the same object.
  const before = latest;
  const target = TARGETS.routine;
  await source.call({ entityId: target, service: "toggle" });
  await settle();
  const after = latest;
  assert.ok(after !== undefined && before !== undefined);
  assert.notEqual(after.entities.get(target), before.entities.get(target), "target changed");
  let kept = 0;
  for (const [id, entity] of before.entities) {
    if (id !== target && after.entities.get(id) === entity) kept += 1;
  }
  assert.equal(kept, 1999, "1,999 entities keep their identity");

  // One change: the synchronous part of call() (copy, rebuild), 200 times.
  const changes: number[] = [];
  for (let i = 0; i < CHANGES; i += 1) {
    const start = performance.now();
    const pending = source.call({ entityId: target, service: "toggle" });
    changes.push(performance.now() - start);
    await pending;
  }
  await settle();
  source.dispose();

  const createMs = median(createRuns);
  const changeMs = median(changes);
  console.log(
    [
      "huge house timings (ms, this machine):",
      `  create house: median of 5 = ${createMs.toFixed(2)}`,
      `  demo source created: ${sourceMs.toFixed(2)}`,
      `  first live snapshot build: ${firstSnapshotMs.toFixed(2)}`,
      `  one change (toggle, incl. snapshot rebuild): median of ${CHANGES} = ${changeMs.toFixed(3)}`,
      `  entities keeping identity after one change: ${kept} of 1999`,
    ].join("\n"),
  );

  for (const [name, value] of [
    ["create", createMs],
    ["source", sourceMs],
    ["first snapshot", firstSnapshotMs],
    ["one change", changeMs],
  ] as const) {
    assert.ok(value < BOUND_MS, `${name} takes ${value} ms, the bound is ${BOUND_MS} ms`);
  }
});
