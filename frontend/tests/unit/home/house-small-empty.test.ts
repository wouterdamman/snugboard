// Proves the small and the empty demo houses: their schema, names, determinism,
// the shared source contract on them, and that both load through the demo source.
// Invented data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createManualClock, DEMO_START } from "../../../demo/clock.ts";
import { createEmptyHouse } from "../../../demo/houses/empty.ts";
import { createSmallHouse } from "../../../demo/houses/small.ts";
import { createDemoSource } from "../../../demo/source.ts";
import type { DemoHouse } from "../../../demo/types.ts";
import { HomeSourceError } from "../../../src/home/errors.ts";
import type { HistoryRequest, HomeSnapshot, HomeSource } from "../../../src/home/types.ts";
import {
  defineHomeSourceContract,
  type HarnessTargets,
  type HomeSourceHarness,
} from "./home-source-contract.ts";

const HOUR = 3_600_000;
/** Whole hours, so every sample sits on the same grid. */
const START = 1_800_000_000_000;

/** The exact names of the small house. Add a name here on purpose, never by accident. */
const SMALL_ENTITY_NAMES = [
  "All lights",
  "Door lock",
  "Garage door",
  "Good night",
  "Home alarm",
  "Living room door",
  "Living room humidity",
  "Living room lamp",
  "Living room plug",
  "Living room temperature",
];
const SMALL_AREA_NAMES = ["Living room"];
const SMALL_FLOOR_NAMES = ["Ground floor"];
const SMALL_DEVICE_NAMES = ["Living room hub"];

const SMALL_TARGETS: HarnessTargets = {
  routine: "light.living_room_lamp",
  deliberate: "lock.door_lock",
  numeric: "sensor.living_room_temperature",
  spans: "light.living_room_lamp",
  group: "group.all_lights",
  garage: "cover.garage_door",
  alarm: "alarm_control_panel.home",
  scene: "scene.good_night",
};

function request(entityId: string, shape: "spans" | "numeric", buckets?: number): HistoryRequest {
  return {
    entityId,
    start: START - 48 * HOUR,
    end: START,
    shape,
    ...(buckets === undefined ? {} : { buckets }),
  };
}

function demoHarness(house: DemoHouse, targets: HarnessTargets | null): HomeSourceHarness {
  const clock = createManualClock(START);
  const source = createDemoSource(house, "normal", clock);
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
    serverTime: () => DEMO_START + (clock.now() - START),
    targets,
    dispose: () => source.dispose(),
  };
}

function uniqueIds(ids: readonly string[], what: string): Set<string> {
  const seen = new Set<string>();
  for (const id of ids) {
    assert.ok(!seen.has(id), `${what} id ${id} is not unique`);
    seen.add(id);
  }
  return seen;
}

function assertCodeOf(error: unknown, code: string): void {
  assert.ok(error instanceof HomeSourceError, `expected HomeSourceError, got ${String(error)}`);
  assert.equal(error.code, code);
}

// ---------------------------------------------------------------------------
// The small house
// ---------------------------------------------------------------------------

test("small house: schema is well formed and every reference resolves", () => {
  const house = createSmallHouse();
  assert.equal(house.id, "small");
  assert.equal(house.floors.length, 1, "exactly one floor");
  assert.equal(house.areas.length, 1, "exactly one area");

  const floorIds = uniqueIds(
    house.floors.map((f) => f.id),
    "floor",
  );
  const areaIds = uniqueIds(
    house.areas.map((a) => a.id),
    "area",
  );
  const deviceIds = uniqueIds(
    house.devices.map((d) => d.id),
    "device",
  );
  const entityIds = uniqueIds(
    house.entities.map((e) => e.id),
    "entity",
  );

  for (const floor of house.floors) assert.ok(floor.name.length > 0, `name of ${floor.id}`);
  for (const area of house.areas) {
    assert.ok(area.name.length > 0, `name of ${area.id}`);
    assert.ok(area.floorId === null || floorIds.has(area.floorId), `floor of ${area.id}`);
    for (const ref of [area.temperatureEntityId, area.humidityEntityId]) {
      assert.ok(ref === null || entityIds.has(ref), `sensor ${ref} of ${area.id} resolves`);
    }
  }
  for (const device of house.devices) {
    assert.ok(device.name !== null && device.name.length > 0, `name of ${device.id}`);
    assert.ok(device.areaId === null || areaIds.has(device.areaId), `area of ${device.id}`);
  }
  for (const entity of house.entities) {
    const dot = entity.id.indexOf(".");
    assert.ok(dot > 0, `${entity.id} has a domain`);
    assert.equal(entity.domain, entity.id.slice(0, dot), `domain of ${entity.id}`);
    assert.ok(entity.name.length > 0, `name of ${entity.id}`);
    assert.ok(entity.deviceId === null || deviceIds.has(entity.deviceId), `device of ${entity.id}`);
    assert.ok(entity.areaId === null || areaIds.has(entity.areaId), `area of ${entity.id}`);
    // Every entity lands in the one room: its own area, or the area of its device.
    const device = house.devices.find((d) => d.id === entity.deviceId);
    const effective = entity.areaId ?? device?.areaId ?? null;
    assert.equal(effective, "living-room", `${entity.id} is in the living room`);
  }
  assert.equal(house.entities.length, 10, "nine entities and the group");
});

test("small house: exact names, as an allowlist", () => {
  const house = createSmallHouse();
  const sorted = (names: readonly string[]) => [...names].sort();
  assert.deepEqual(
    sorted(house.entities.map((e) => e.name)),
    sorted(SMALL_ENTITY_NAMES),
    "entity names",
  );
  assert.deepEqual(sorted(house.areas.map((a) => a.name)), sorted(SMALL_AREA_NAMES), "area names");
  assert.deepEqual(
    sorted(house.floors.map((f) => f.name)),
    sorted(SMALL_FLOOR_NAMES),
    "floor names",
  );
  assert.deepEqual(
    sorted(house.devices.map((d) => d.name ?? "")),
    sorted(SMALL_DEVICE_NAMES),
    "device names",
  );
});

test("small house: the area points at its temperature sensor", () => {
  const house = createSmallHouse();
  const area = house.areas[0];
  assert.equal(area?.temperatureEntityId, SMALL_TARGETS.numeric);
});

test("small house: two calls give the same house and the same history", () => {
  const a = createSmallHouse();
  const b = createSmallHouse();
  assert.equal(a.id, b.id);
  assert.equal(a.seed, b.seed);
  assert.deepEqual(a.floors, b.floors);
  assert.deepEqual(a.areas, b.areas);
  assert.deepEqual(a.devices, b.devices);
  assert.deepEqual(a.entities, b.entities);
  for (const shape of ["numeric", "spans"] as const) {
    const req = request(SMALL_TARGETS.numeric, shape, 12);
    assert.deepEqual(a.history(req, START), b.history(req, START));
    assert.deepEqual(a.history(req, START), a.history(req, START + HOUR));
  }
});

defineHomeSourceContract("demo small house", () => demoHarness(createSmallHouse(), SMALL_TARGETS));

// ---------------------------------------------------------------------------
// The empty house
// ---------------------------------------------------------------------------

defineHomeSourceContract("demo empty house", () => demoHarness(createEmptyHouse(), null), {
  targets: false,
});

function collect(source: HomeSource): { seen: HomeSnapshot[]; unsubscribe: () => void } {
  const seen: HomeSnapshot[] = [];
  const unsubscribe = source.subscribe((home) => seen.push(home));
  return { seen, unsubscribe };
}

test("empty house: the source reaches live with empty maps and no errors", async () => {
  const harness = demoHarness(createEmptyHouse(), null);
  try {
    const c = collect(harness.source);
    await harness.settle();
    const last = c.seen[c.seen.length - 1];
    assert.ok(last, "a snapshot was delivered");
    assert.equal(last.freshness, "live");
    assert.equal(last.connection, "connected");
    assert.equal(last.staleSince, null);
    assert.equal(harness.source.connection(), "connected");
    assert.equal(last.floors.size, 0);
    assert.equal(last.areas.size, 0);
    assert.equal(last.devices.size, 0);
    assert.equal(last.entities.size, 0);
    c.unsubscribe();
  } finally {
    harness.dispose();
  }
});

test("empty house: every call rejects with unknown_entity", async () => {
  const harness = demoHarness(createEmptyHouse(), null);
  try {
    await harness.settle();
    for (const entityId of ["light.anything", "lock.anything", "switch.anything"]) {
      await assert.rejects(
        harness.source.call({ entityId, service: "toggle" }),
        (error: unknown) => {
          assertCodeOf(error, "unknown_entity");
          return true;
        },
        entityId,
      );
    }
  } finally {
    harness.dispose();
  }
});

test("empty house: history rejects with unknown_entity, from the source and the house", async () => {
  const house = createEmptyHouse();
  const harness = demoHarness(house, null);
  try {
    await harness.settle();
    const end = harness.now();
    await assert.rejects(
      harness.source.history({
        entityId: "sensor.anything",
        start: end - HOUR,
        end,
        shape: "numeric",
      }),
      (error: unknown) => {
        assertCodeOf(error, "unknown_entity");
        return true;
      },
    );
    assert.throws(
      () => house.history(request("sensor.anything", "numeric"), START),
      (error: unknown) => {
        assertCodeOf(error, "unknown_entity");
        return true;
      },
    );
  } finally {
    harness.dispose();
  }
});

// ---------------------------------------------------------------------------
// Both houses on the normal network
// ---------------------------------------------------------------------------

test("both houses load through the demo source on the normal network", async () => {
  const houses: [DemoHouse, number][] = [
    [createSmallHouse(), 10],
    [createEmptyHouse(), 0],
  ];
  for (const [house, count] of houses) {
    const harness = demoHarness(house, null);
    try {
      const seen: HomeSnapshot[] = [];
      harness.source.subscribe((home) => {
        seen.push(home);
      });
      await harness.settle();
      const last = seen[seen.length - 1];
      assert.ok(last, `${house.id}: a snapshot was delivered`);
      assert.equal(last.freshness, "live", `${house.id} is live`);
      assert.equal(last.connection, "connected", `${house.id} is connected`);
      assert.equal(last.entities.size, count, `${house.id} entity count`);
    } finally {
      harness.dispose();
    }
  }
});
