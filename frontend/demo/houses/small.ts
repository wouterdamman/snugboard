// The small demo house: one floor, one room (living room), one device and nine
// invented entities with generic names. Nothing here comes from a real home.
import type {
  Area,
  Device,
  Entity,
  Floor,
  HistoryBucket,
  HistoryRequest,
  HistoryResult,
  HistorySpan,
} from "../../src/home/types.ts";
import type { DemoHouse } from "../types.ts";

const SEED = 20261228;
/** A fixed time for every "last changed", so the house is the same on every call. */
const LAST_CHANGED = Date.UTC(2026, 11, 28, 6, 0, 0);
const HOUR = 3_600_000;
/** A span of history lasts this long, then the state flips. */
const SPAN_BLOCK = 3 * HOUR;
const DEFAULT_BUCKETS = 24;
const MAX_BUCKETS = 500;

interface Placement {
  readonly device?: string;
  readonly area?: string;
}

function entity(
  id: string,
  name: string,
  value: string,
  placement: Placement,
  attributes: Readonly<Record<string, unknown>> = {},
): Entity {
  return {
    id,
    domain: id.slice(0, id.indexOf(".")),
    name,
    deviceId: placement.device ?? null,
    areaId: placement.area ?? null,
    hidden: false,
    category: null,
    registered: true,
    iconName: null,
    state: {
      value,
      availability: "available",
      attributes: new Map<string, unknown>(Object.entries(attributes)),
      lastChanged: LAST_CHANGED,
    },
  };
}

/** One hourly sample, rounded to 0.1. A pure function of the absolute time. */
function sample(time: number, offset: number): number {
  return Math.round((20 + 5 * Math.sin(time / (7 * HOUR)) + offset) * 10) / 10;
}

function spansOf(start: number, end: number): HistorySpan[] {
  const spans: HistorySpan[] = [];
  for (let from = start; from < end; ) {
    const block = Math.floor(from / SPAN_BLOCK);
    const to = Math.min(end, (block + 1) * SPAN_BLOCK);
    spans.push({ from, to, value: block % 2 === 1 ? "on" : "off", availability: "available" });
    from = to;
  }
  return spans;
}

/** Buckets from 1 to 500, equal in width, with the hourly samples inside them. Empty buckets are left out. */
function bucketsOf(start: number, end: number, requested: number, offset: number): HistoryBucket[] {
  const count = Math.min(MAX_BUCKETS, Math.max(1, Math.floor(requested)));
  const edge = (i: number) => start + Math.floor((i * (end - start)) / count);
  const buckets: HistoryBucket[] = [];
  for (let i = 0; i < count; i += 1) {
    const from = edge(i);
    const to = edge(i + 1);
    let sum = 0;
    let min = Number.POSITIVE_INFINITY;
    let max = Number.NEGATIVE_INFINITY;
    let n = 0;
    for (let t = Math.ceil(from / HOUR) * HOUR; t < to; t += HOUR) {
      const value = sample(t, offset);
      sum += value;
      min = Math.min(min, value);
      max = Math.max(max, value);
      n += 1;
    }
    if (n === 0) continue;
    // Rounding must never put the mean outside the real extremes.
    const mean = Math.min(max, Math.max(min, sum / n));
    buckets.push({ from, to, mean, min, max, count: n });
  }
  return buckets;
}

function history(request: HistoryRequest): HistoryResult {
  const { entityId, start, end } = request;
  if (request.shape === "spans") {
    return { shape: "spans", entityId, start, end, spans: spansOf(start, end) };
  }
  const requested =
    request.buckets === undefined || Number.isNaN(request.buckets)
      ? DEFAULT_BUCKETS
      : request.buckets;
  const offset = entityId.length % 3;
  return {
    shape: "numeric",
    entityId,
    start,
    end,
    unit: "°C",
    buckets: bucketsOf(start, end, requested, offset),
  };
}

export function createSmallHouse(): DemoHouse {
  const floors: readonly Floor[] = [{ id: "ground", name: "Ground floor", level: 0 }];
  const areas: readonly Area[] = [
    {
      id: "living-room",
      name: "Living room",
      floorId: "ground",
      temperatureEntityId: "sensor.living_room_temperature",
      humidityEntityId: "sensor.living_room_humidity",
    },
  ];
  const devices: readonly Device[] = [
    { id: "dev-living-room", name: "Living room hub", areaId: "living-room" },
  ];
  const entities: readonly Entity[] = [
    entity("light.living_room_lamp", "Living room lamp", "on", { device: "dev-living-room" }),
    entity("switch.living_room_plug", "Living room plug", "off", { device: "dev-living-room" }),
    entity(
      "sensor.living_room_temperature",
      "Living room temperature",
      "21.5",
      {
        device: "dev-living-room",
      },
      { device_class: "temperature", unit_of_measurement: "°C" },
    ),
    entity(
      "sensor.living_room_humidity",
      "Living room humidity",
      "48",
      {
        device: "dev-living-room",
      },
      { device_class: "humidity", unit_of_measurement: "%" },
    ),
    entity(
      "binary_sensor.living_room_door",
      "Living room door",
      "off",
      { area: "living-room" },
      {
        device_class: "door",
      },
    ),
    entity("lock.door_lock", "Door lock", "locked", { area: "living-room" }),
    entity(
      "cover.garage_door",
      "Garage door",
      "closed",
      { area: "living-room" },
      { device_class: "garage" },
    ),
    entity("alarm_control_panel.home", "Home alarm", "disarmed", { area: "living-room" }),
    entity(
      "scene.good_night",
      "Good night",
      "2026-01-01T00:00:00+00:00",
      { area: "living-room" },
      { entity_id: ["light.living_room_lamp", "lock.door_lock"] },
    ),
    entity(
      "group.all_lights",
      "All lights",
      "on",
      { area: "living-room" },
      {
        entity_id: ["light.living_room_lamp"],
      },
    ),
  ];
  return { id: "small", seed: SEED, floors, areas, devices, entities, history };
}
