// Proves the demo source: it passes the shared contract with the manual clock,
// and the clock runs timers in order.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createManualClock, DEMO_START } from "../../../demo/clock.ts";
import { createDemoSource } from "../../../demo/source.ts";
import type { DemoHouse } from "../../../demo/types.ts";
import type {
  Area,
  Device,
  Entity,
  Floor,
  HistoryBucket,
  HistoryRequest,
  HistoryResult,
  HistorySpan,
} from "../../../src/home/types.ts";
import { defineHomeSourceContract } from "./home-source-contract.ts";

const HOUR = 3_600_000;
/** Whole hours, so every sample sits on the same grid. */
const START = 1_800_000_000_000;

function sample(id: string, time: number): number {
  return 20 + 5 * Math.sin(time / (7 * HOUR)) + (id.length % 3);
}

/** Pure function of the request and the absolute sample times, so a longer period never has a lower peak. */
function historyOf(request: HistoryRequest): HistoryResult {
  const { entityId, start, end } = request;
  if (request.shape === "spans") {
    const spans: HistorySpan[] = [];
    for (let from = start; from < end; ) {
      const to = Math.min(end, (Math.floor(from / (3 * HOUR)) + 1) * 3 * HOUR);
      const value = Math.floor(from / (3 * HOUR)) % 2 === 1 ? "on" : "off";
      spans.push({ from, to, value, availability: "available" });
      from = to;
    }
    return { shape: "spans", entityId, start, end, spans };
  }
  const count = Math.min(500, Math.max(1, Math.floor(request.buckets ?? 24)));
  const edge = (i: number) => start + Math.floor((i * (end - start)) / count);
  const buckets: HistoryBucket[] = [];
  for (let i = 0; i < count; i += 1) {
    const from = edge(i);
    const to = edge(i + 1);
    const values: number[] = [];
    for (let t = Math.ceil(from / HOUR) * HOUR; t < to; t += HOUR) {
      values.push(sample(entityId, t));
    }
    if (values.length === 0) continue;
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    buckets.push({
      from,
      to,
      mean,
      min: Math.min(...values),
      max: Math.max(...values),
      count: values.length,
    });
  }
  return { shape: "numeric", entityId, start, end, unit: "C", buckets };
}

function entityOf(
  id: string,
  name: string,
  value: string,
  deviceId: string | null,
  attributes: Record<string, unknown> = {},
): Entity {
  return {
    id,
    domain: id.split(".")[0] ?? "",
    name,
    deviceId,
    areaId: null,
    hidden: false,
    category: null,
    registered: true,
    iconName: null,
    state: {
      value,
      availability: "available",
      attributes: new Map(Object.entries(attributes)),
      lastChanged: START,
    },
  };
}

const floors: Floor[] = [{ id: "ground", name: "Ground floor", level: 0 }];
const areas: Area[] = [
  {
    id: "main-room",
    name: "Main room",
    floorId: "ground",
    temperatureEntityId: "sensor.temperature",
    humidityEntityId: null,
  },
];
const devices: Device[] = [{ id: "device_1", name: "Demo device", areaId: "main-room" }];
const entities: Entity[] = [
  entityOf("light.lamp", "Lamp", "on", "device_1"),
  entityOf("light.other", "Other lamp", "off", "device_1"),
  entityOf("lock.door", "Door", "locked", "device_1"),
  entityOf("sensor.temperature", "Temperature", "21.5", "device_1", { unit_of_measurement: "C" }),
  entityOf("group.all_lights", "All lights", "on", null, {
    entity_id: ["light.lamp", "light.other"],
  }),
  entityOf("cover.garage_door", "Garage door", "closed", "device_1", { device_class: "garage" }),
  entityOf("alarm_control_panel.home", "Home alarm", "disarmed", "device_1"),
  entityOf("scene.good_night", "Good night", "2026-01-01T00:00:00+00:00", null, {
    entity_id: ["light.lamp", "lock.door"],
  }),
];

function testHouse(): DemoHouse {
  return { id: "default", seed: 1, floors, areas, devices, entities, history: historyOf };
}

defineHomeSourceContract("demo", () => {
  const clock = createManualClock(START);
  const source = createDemoSource(testHouse(), "normal", clock);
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
    targets: {
      routine: "light.lamp",
      deliberate: "lock.door",
      numeric: "sensor.temperature",
      spans: "light.lamp",
      group: "group.all_lights",
      garage: "cover.garage_door",
      alarm: "alarm_control_panel.home",
      scene: "scene.good_night",
    },
    dispose: () => source.dispose(),
  };
});

// The slow, offline and dropping networks: see demo-network.test.ts.

test("manual clock runs due timers in order and never early", () => {
  const clock = createManualClock(1000);
  const order: string[] = [];
  clock.setTimeout(() => order.push("later"), 50);
  clock.setTimeout(() => order.push("first"), 10);
  const cancelled = clock.setTimeout(() => order.push("never"), 20);
  clock.clearTimeout(cancelled);
  clock.advance(9);
  assert.deepEqual(order, []);
  clock.advance(1);
  assert.deepEqual(order, ["first"]);
  assert.equal(clock.now(), 1010);
  clock.advance(100);
  assert.deepEqual(order, ["first", "later"]);
});
