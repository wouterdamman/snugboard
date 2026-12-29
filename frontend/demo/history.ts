// Deterministic history for a demo house. A pure function of (seed, request, now):
// it never reads the clock. Every sample depends only on the seed, the entity id
// and the absolute hour, so a longer period always contains the same samples as a
// shorter one. That keeps the peak of a longer period at least as high.
import type {
  Entity,
  HistoryBucket,
  HistoryRequest,
  HistoryResult,
  HistorySpan,
} from "../src/home/types.ts";
import { createRandom } from "./random.ts";
import type { DemoHouse } from "./types.ts";

const HOUR = 3_600_000;
const MAX_BUCKETS = 500;
const DEFAULT_BUCKETS = 24;
/** Longer requests are cut to their last 50 years, so a hostile period cannot make the loop endless. */
const MAX_HOURS = 24 * 366 * 50;

type History = DemoHouse["history"];

/** How an entity's numbers look: centre, swing and limits, from its unit and device class. */
interface Profile {
  readonly unit: string | null;
  readonly base: number;
  readonly amplitude: number;
  readonly low: number | null;
  readonly high: number | null;
  readonly phase: number;
}

function fnv(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash;
}

/** Finaliser of murmur3: spreads the bits of a 32-bit value. */
function mix(value: number): number {
  let h = value ^ (value >>> 16);
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h;
}

/** A number in [0, 1) that depends only on the seed, the key and the slot (an hour). */
function slotRandom(seed: number, key: string, slot: number): number {
  return createRandom(mix(seed ^ mix(fnv(key)) ^ Math.imul(slot, 0x9e3779b1))).next();
}

function textOf(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function profileOf(seed: number, entity: Entity): Profile {
  const attributes = entity.state?.attributes;
  const unit = textOf(attributes?.get("unit_of_measurement"));
  const deviceClass = textOf(attributes?.get("device_class"));
  const phase = 2 * Math.PI * slotRandom(seed, entity.id, -1);
  if (deviceClass === "battery") {
    return { unit, base: 80, amplitude: 4, low: 0, high: 100, phase };
  }
  if (deviceClass === "humidity" || unit === "%") {
    return { unit, base: 50, amplitude: 8, low: 0, high: 100, phase };
  }
  if (deviceClass === "temperature" || unit === "°C") {
    return { unit, base: 21, amplitude: 2.5, low: null, high: null, phase };
  }
  if (deviceClass === "power" || unit === "W") {
    return { unit, base: 150, amplitude: 90, low: 0, high: null, phase };
  }
  return { unit, base: 10, amplitude: 3, low: null, high: null, phase };
}

/** One sample per whole hour: a smooth daily curve plus a little seeded noise. */
function sampleAt(seed: number, entity: Entity, profile: Profile, hour: number): number {
  const hourOfDay = ((hour % 24) + 24) % 24;
  const curve =
    profile.base + profile.amplitude * Math.sin((2 * Math.PI * hourOfDay) / 24 + profile.phase);
  const noise = profile.amplitude * 0.1 * (2 * slotRandom(seed, entity.id, hour) - 1);
  let value = curve + noise;
  if (profile.low !== null && value < profile.low) value = profile.low;
  if (profile.high !== null && value > profile.high) value = profile.high;
  return Math.round(value * 100) / 100;
}

function clampBuckets(requested: number | undefined): number {
  const wanted = requested === undefined || Number.isNaN(requested) ? DEFAULT_BUCKETS : requested;
  return Math.min(MAX_BUCKETS, Math.max(1, Math.floor(wanted)));
}

/** The period, cut to what has happened by `now` and to MAX_HOURS. */
function limitsOf(request: HistoryRequest, now: number): { start: number; end: number } {
  const end = Math.min(request.end, Math.floor(now) + 1);
  const start = Math.max(request.start, end - MAX_HOURS * HOUR);
  return { start, end };
}

function numericHistory(
  seed: number,
  entity: Entity,
  request: HistoryRequest,
  now: number,
): HistoryResult {
  const profile = profileOf(seed, entity);
  const { start, end } = request;
  const count = clampBuckets(request.buckets);
  const reach = limitsOf(request, now);
  const span = end - start;
  const buckets: HistoryBucket[] = [];
  for (let i = 0; i < count; i += 1) {
    const from = start + Math.floor((i * span) / count);
    const to = i === count - 1 ? end : start + Math.floor(((i + 1) * span) / count);
    const stop = Math.min(to, reach.end);
    let sum = 0;
    let min = Number.POSITIVE_INFINITY;
    let max = Number.NEGATIVE_INFINITY;
    let n = 0;
    for (let hour = Math.ceil(from / HOUR); hour * HOUR < stop; hour += 1) {
      if (hour * HOUR < reach.start) continue;
      const value = sampleAt(seed, entity, profile, hour);
      sum += value;
      min = Math.min(min, value);
      max = Math.max(max, value);
      n += 1;
    }
    if (n === 0) {
      // No sample in this block: the last one still holds, like in the real source.
      if (from >= stop || from < reach.start) continue;
      const held = sampleAt(seed, entity, profile, Math.ceil(from / HOUR) - 1);
      buckets.push({ from, to, mean: held, min: held, max: held, count: 1 });
      continue;
    }
    const mean = Math.min(max, Math.max(min, sum / n));
    buckets.push({ from, to, mean, min, max, count: n });
  }
  return {
    shape: "numeric",
    entityId: request.entityId,
    start,
    end,
    unit: profile.unit,
    buckets,
  };
}

/** The two states of a domain: [off, on]. Locks and covers have their own words. */
function statesOf(domain: string): readonly [string, string] {
  if (domain === "lock") return ["locked", "unlocked"];
  if (domain === "cover") return ["closed", "open"];
  return ["off", "on"];
}

function spanHistory(
  seed: number,
  entity: Entity,
  request: HistoryRequest,
  now: number,
): HistoryResult {
  const [off, on] = statesOf(entity.domain);
  const { start, end } = limitsOf(request, now);
  const spans: HistorySpan[] = [];
  for (let hour = Math.floor(start / HOUR); hour * HOUR < end; hour += 1) {
    const from = Math.max(start, hour * HOUR);
    const to = Math.min(end, (hour + 1) * HOUR);
    if (to <= from) continue;
    const value = slotRandom(seed, `${entity.id}#spans`, hour) < 0.35 ? on : off;
    const last = spans[spans.length - 1];
    if (last !== undefined && last.value === value && last.to === from) {
      spans[spans.length - 1] = { from: last.from, to, value, availability: "available" };
    } else {
      spans.push({ from, to, value, availability: "available" });
    }
  }
  return {
    shape: "spans",
    entityId: request.entityId,
    start: request.start,
    end: request.end,
    spans,
  };
}

function emptyResult(request: HistoryRequest): HistoryResult {
  if (request.shape === "spans") {
    return {
      shape: "spans",
      entityId: request.entityId,
      start: request.start,
      end: request.end,
      spans: [],
    };
  }
  return {
    shape: "numeric",
    entityId: request.entityId,
    start: request.start,
    end: request.end,
    unit: null,
    buckets: [],
  };
}

/**
 * The history function of a demo house. Unknown entities and empty periods give
 * an empty result. Spans are on/off periods of whole hours, merged when equal.
 * Numeric results are buckets of hourly samples, with mean, min, max and count.
 */
export function createHistory(seed: number, entities: readonly Entity[]): History {
  const index = new Map<string, Entity>();
  for (const entity of entities) index.set(entity.id, entity);

  return (request: HistoryRequest, now: number): HistoryResult => {
    const entity = index.get(request.entityId);
    if (entity === undefined || !(request.start < request.end)) return emptyResult(request);
    if (request.shape === "spans") return spanHistory(seed, entity, request, now);
    return numericHistory(seed, entity, request, now);
  };
}
