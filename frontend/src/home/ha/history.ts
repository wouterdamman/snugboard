// Turns the answer of `history/history_during_period` into the two shapes of HistoryResult. The
// rows are `{ s, lc?, lu }` (core `components/history/websocket_api.py`, frontend `src/data/
// history.ts`): `s` is the state, `lu` the time of the last update and `lc` the time of the last
// change, both in seconds, and `lc` wins when it is there. Everything in the answer is hostile: a
// row that is not what it should be is left out, the others stay.
//
// Fetched at the first history that somebody opens. It imports types only: anything that it shared
// with the first load would become one more file of the first load.
import type {
  Availability,
  Entity,
  HistoryBucket,
  HistoryRequest,
  HistoryResult,
  HistorySpan,
} from "../types.ts";

export interface Row {
  /** Milliseconds since the epoch. */
  readonly at: number;
  readonly value: string;
}

/** The rows of one entity from the answer, in time order. Anything that is not a row, or has a state longer than `limit`, is dropped. */
export function rowsOf(answer: unknown, entityId: string, limit: number): readonly Row[] {
  if (typeof answer !== "object" || answer === null) return [];
  const list: unknown = (answer as Record<string, unknown>)[entityId];
  if (!Array.isArray(list)) return [];
  const rows: Row[] = [];
  for (const row of list) {
    if (typeof row !== "object" || row === null) continue;
    const record = row as Record<string, unknown>;
    // floor-ok: `s` is the key of a history row of Home Assistant, not a browser API
    const text = record.s;
    const seconds = typeof record.lc === "number" && record.lc !== 0 ? record.lc : record.lu;
    if (typeof text !== "string" || text.length > limit) continue;
    if (typeof seconds !== "number" || !Number.isFinite(seconds)) continue;
    rows.push({ at: Math.floor(seconds * 1000), value: text });
  }
  // Home Assistant sends them in order. A row that goes back in time is not trusted: sort, and let
  // the index break a tie, because Array.prototype.sort is not stable before Chrome 70.
  return rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => a.row.at - b.row.at || a.index - b.index)
    .map(({ row }) => row);
}

function availabilityOf(value: string): Availability {
  if (value === "unavailable") return "unavailable";
  if (value === "unknown") return "unknown";
  return "available";
}

/**
 * Periods with one state, inside [start, end) and not later than `now` (the future is not known).
 * The first period starts at the first row inside the period. Equal neighbours are one period.
 */
export function spansOf(
  rows: readonly Row[],
  start: number,
  end: number,
  now: number,
): HistorySpan[] {
  const stop = Math.min(end, now);
  const spans: HistorySpan[] = [];
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i] as Row;
    const from = Math.max(start, row.at);
    const next = rows[i + 1];
    const to = Math.min(stop, next === undefined ? stop : next.at);
    if (to <= from) continue;
    const last = spans[spans.length - 1];
    if (last !== undefined && last.value === row.value && last.to === from) {
      spans[spans.length - 1] = { ...last, to };
    } else {
      spans.push({ from, to, value: row.value, availability: availabilityOf(row.value) });
    }
  }
  return spans;
}

/**
 * Buckets of the numbers in the rows. A row that is not a plain decimal is left out. Home Assistant
 * writes a row only when the state changes, so a value holds until the next row, whatever the next
 * row is. The `mean` of a bucket is weighted by how long each value lasted inside it, and not by
 * the number of reports: a sensor that reports every minute for an hour must not outweigh the
 * value that held for the day before. `known` is the time that a value was known in the bucket.
 * `min` and `max` are the real extremes of the values that held in the bucket and of its rows, so a
 * longer period never shows a lower peak than a shorter one inside it, and a value that held from
 * before the bucket counts. `count` is the number of rows in the bucket, at least 1.
 *
 * After a row that is not a number (unavailable, unknown), before the first row and after `now`
 * nothing is known: that time is not part of any bucket, and a bucket with no time at all is left out.
 * A row that is replaced at the same moment holds no time and is not counted.
 */
export function bucketsOf(
  rows: readonly Row[],
  start: number,
  end: number,
  count: number,
  now: number,
  /** The number that a state is, or null (`parseDecimal`). */
  numberOf: (state: string) => number | null,
): HistoryBucket[] {
  const span = end - start;
  const stop = Math.min(end, now);
  const edge = (i: number) => start + Math.floor((i * span) / count);
  const sums: (
    | { mean: number; known: number; min: number; max: number; reports: number }
    | undefined
  )[] = [];
  for (let r = 0; r < rows.length; r += 1) {
    const row = rows[r] as Row;
    const value = numberOf(row.value);
    // The value holds from its row (or the start) to the next row (or the end of what is known).
    const from = Math.max(start, row.at);
    const to = Math.min(stop, rows[r + 1]?.at ?? stop);
    if (value === null || !(from < to)) continue;
    let i = Math.min(count - 1, Math.floor(((from - start) * count) / span));
    // The division can be a hair off: the edges decide which bucket a time is in.
    while (i + 1 < count && edge(i + 1) <= from) i += 1;
    while (i > 0 && edge(i) > from) i -= 1;
    for (let time = from; time < to; i += 1) {
      const until = Math.min(to, edge(i + 1));
      const sum = sums[i] ?? { mean: 0, known: 0, min: value, max: value, reports: 0 };
      sums[i] = sum;
      sum.known += until - time;
      sum.mean += ((value - sum.mean) * (until - time)) / sum.known;
      sum.min = Math.min(sum.min, value);
      sum.max = Math.max(sum.max, value);
      if (time === row.at) sum.reports += 1;
      time = until;
    }
  }
  const buckets: HistoryBucket[] = [];
  sums.forEach((sum, i) => {
    if (sum === undefined) return;
    buckets.push({
      from: edge(i),
      to: edge(i + 1),
      // The mean of floating point numbers can fall a hair outside [min, max].
      mean: Math.min(sum.max, Math.max(sum.min, sum.mean)),
      min: sum.min,
      max: sum.max,
      count: Math.max(1, sum.reports),
      known: sum.known,
    });
  });
  return buckets;
}

/** Numeric history: the number of buckets when none is asked, and the limits. */
const DEFAULT_BUCKETS = 24;
const MAX_BUCKETS = 500;

function clampBuckets(requested: number | undefined): number {
  const wanted =
    typeof requested !== "number" || Number.isNaN(requested) ? DEFAULT_BUCKETS : requested;
  return Math.min(MAX_BUCKETS, Math.max(1, Math.floor(wanted)));
}

/** What the source gives along, because this file imports nothing. */
interface Tools {
  /** A state longer than this is dropped. */
  readonly limit: number;
  readonly cleanName: (value: unknown) => string | null;
  readonly parseDecimal: (state: string) => number | null;
}

/** The whole answer to one request. `now` is the time of Home Assistant. */
export function resultOf(
  answer: unknown,
  { shape, start, end, buckets }: HistoryRequest,
  { id: entityId, state }: Entity,
  now: number,
  { limit, cleanName, parseDecimal }: Tools,
): HistoryResult {
  const rows = rowsOf(answer, entityId, limit);
  if (shape === "spans")
    return { shape, entityId, start, end, spans: spansOf(rows, start, end, now) };
  return {
    shape,
    entityId,
    start,
    end,
    unit: cleanName(state?.attributes.get("unit_of_measurement")),
    buckets: bucketsOf(rows, start, end, clampBuckets(buckets), now, parseDecimal),
  };
}
