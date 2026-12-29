// Turns the answer of `history/history_during_period` into the two shapes of HistoryResult. The
// rows are `{ s, lc?, lu }` (core `components/history/websocket_api.py`, frontend `src/data/
// history.ts`): `s` is the state, `lu` the time of the last update and `lc` the time of the last
// change, both in seconds, and `lc` wins when it is there. Everything in the answer is hostile: a
// row that is not what it should be is left out, the others stay.
import { parseDecimal } from "../text.ts";
import type { Availability, HistoryBucket, HistorySpan } from "../types.ts";
import { MAX_STATE_LENGTH } from "./settings.ts";

export interface Row {
  /** Milliseconds since the epoch. */
  readonly at: number;
  readonly value: string;
}

/** The rows of one entity from the answer, in time order. Anything that is not a row is dropped. */
export function rowsOf(answer: unknown, entityId: string): readonly Row[] {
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
    if (typeof text !== "string" || text.length > MAX_STATE_LENGTH) continue;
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

interface Sum {
  total: number;
  min: number;
  max: number;
  count: number;
}

/**
 * Buckets of the numbers in the rows. A row that is not a plain decimal is left out. `min` and `max`
 * are the real extremes of the rows in the bucket, and `mean` is their average, so a longer period
 * never shows a lower peak than a shorter one inside it.
 *
 * Home Assistant writes a row only when the state changes, so a bucket without a row means that the
 * last value still held, like in `spansOf`. It has that value and counts as one row. After a row
 * that is not a number (unavailable, unknown), before the first row and after `now` nothing is
 * known: those buckets are left out.
 */
export function bucketsOf(
  rows: readonly Row[],
  start: number,
  end: number,
  count: number,
  now: number,
): HistoryBucket[] {
  const span = end - start;
  const edge = (i: number) => start + Math.floor((i * span) / count);
  const sums: (Sum | undefined)[] = new Array(count);
  for (const row of rows) {
    const value = parseDecimal(row.value);
    if (value === null || row.at < start || row.at >= end) continue;
    let i = Math.min(count - 1, Math.floor(((row.at - start) * count) / span));
    // The division can be a hair off: the edges decide which bucket a row is in.
    while (i + 1 < count && edge(i + 1) <= row.at) i += 1;
    while (i > 0 && edge(i) > row.at) i -= 1;
    const sum = sums[i];
    if (sum === undefined) sums[i] = { total: value, min: value, max: value, count: 1 };
    else {
      sum.total += value;
      sum.min = Math.min(sum.min, value);
      sum.max = Math.max(sum.max, value);
      sum.count += 1;
    }
  }
  const buckets: HistoryBucket[] = [];
  let next = 0;
  let held: number | null = null;
  for (let i = 0; i < count; i += 1) {
    const from = edge(i);
    const to = edge(i + 1);
    const sum = sums[i];
    if (sum !== undefined) {
      // The mean of floating point numbers can fall a hair outside [min, max].
      const mean = Math.min(sum.max, Math.max(sum.min, sum.total / sum.count));
      buckets.push({ from, to, mean, min: sum.min, max: sum.max, count: sum.count });
    }
    // The last row before the end of this bucket decides what holds from there on.
    for (let row = rows[next]; row !== undefined && row.at < to; row = rows[next]) {
      held = parseDecimal(row.value);
      next += 1;
    }
    if (sum === undefined && held !== null && from < now && from < to) {
      buckets.push({ from, to, mean: held, min: held, max: held, count: 1 });
    }
  }
  return buckets;
}
