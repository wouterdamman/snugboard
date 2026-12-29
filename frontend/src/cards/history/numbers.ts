// The numbers of a numeric history (contract 1.4 to 1.7, section 6). The line shows the averages
// (`mean`) of the buckets, with a break where buckets are missing. The table shows the real highest
// and lowest with their time, from `max` and `min` of the buckets and never from the line: an
// average hides a peak, and a longer period must never show a lower peak than a shorter one inside
// it. Everything from the source is hostile, so a bucket with a value that is not a finite number is
// left out. Pure: no DOM, so that node can test it.
import type { HistoryBucket } from "../../home/types.ts";

/** A bucket that is fit to use: every number finite, time going forward. */
export interface Bucket {
  readonly from: number;
  readonly to: number;
  readonly mean: number;
  readonly min: number;
  readonly max: number;
  readonly count: number;
}

export interface Extreme {
  /** The real value, from `min` or `max` of a bucket. */
  readonly value: number;
  /** The start of the bucket that holds it: Home Assistant does not say more. */
  readonly at: number;
}

/** A point of the line: x and y are 0 to 1 within the drawing, from the numbers of the buckets. */
export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface NumberSummary {
  readonly highest: Extreme;
  readonly lowest: Extreme;
  /** The average of the period, each bucket counted by the rows it holds. */
  readonly average: number;
  /** When the first bucket starts: Home Assistant may keep less than the period. */
  readonly dataFrom: number;
  /** Parts of the line. A new part starts where a bucket is missing. */
  readonly lineParts: readonly (readonly Point[])[];
}

/** Buckets that touch (the end of one is the start of the next) are in one part of the line. */
const TOUCH_MS = 1;

const finite = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

/** The buckets that can be used, in time order. Anything else is left out. */
export function usableBuckets(buckets: readonly HistoryBucket[] | undefined): Bucket[] {
  if (!Array.isArray(buckets)) return [];
  const kept: { bucket: Bucket; index: number }[] = [];
  buckets.forEach((raw, index) => {
    if (typeof raw !== "object" || raw === null) return;
    const { from, to, mean, min, max, count } = raw as Partial<Record<keyof Bucket, unknown>>;
    if (!finite(from) || !finite(to) || !finite(mean) || !finite(min) || !finite(max)) return;
    if (!(from < to) || min > max) return;
    kept.push({
      bucket: {
        from,
        to,
        // The average of a bucket cannot lie outside its real extremes.
        mean: Math.min(max, Math.max(min, mean)),
        min,
        max,
        count: finite(count) && count >= 1 ? count : 1,
      },
      index,
    });
  });
  // Array.prototype.sort is not stable before Chrome 70: the index breaks a tie.
  return kept
    .sort((a, b) => a.bucket.from - b.bucket.from || a.index - b.index)
    .map((k) => k.bucket);
}

/** Where `value` lies between `low` and `high`, 0 to 1. Halves first, so that huge numbers cannot overflow. */
export function shareOf(value: number, low: number, high: number): number {
  const width = high / 2 - low / 2;
  if (!(width > 0)) return 0.5;
  return Math.min(1, Math.max(0, (value / 2 - low / 2) / width));
}

/**
 * The line: one part per run of touching buckets, a point at the middle of each bucket. X is the
 * share of [start, end], so that a short history sits at the right of a long period instead of
 * being stretched over all of it. Y is 0 (the lowest average) to 1 (the highest); it points up, and
 * the drawing flips it. Averages only: the real extremes are in the table.
 */
export function lineOf(buckets: readonly Bucket[], start: number, end: number): Point[][] {
  if (buckets.length === 0) return [];
  let low = Number.POSITIVE_INFINITY;
  let high = Number.NEGATIVE_INFINITY;
  for (const bucket of buckets) {
    low = Math.min(low, bucket.mean);
    high = Math.max(high, bucket.mean);
  }
  const parts: Point[][] = [];
  let current: Point[] = [];
  let previous: Bucket | undefined;
  for (const bucket of buckets) {
    if (previous !== undefined && bucket.from - previous.to > TOUCH_MS && current.length > 0) {
      parts.push(current);
      current = [];
    }
    current.push({
      x: shareOf((bucket.from + bucket.to) / 2, start, end),
      y: shareOf(bucket.mean, low, high),
    });
    previous = bucket;
  }
  if (current.length > 0) parts.push(current);
  return parts;
}

/** The real highest and lowest, the average and the start of the data. Null when there is nothing. */
export function summarize(
  buckets: readonly Bucket[],
  start: number,
  end: number,
): NumberSummary | null {
  const first = buckets[0];
  if (first === undefined) return null;
  let highest: Extreme = { value: first.max, at: first.from };
  let lowest: Extreme = { value: first.min, at: first.from };
  let average = first.mean;
  let rows = 0;
  for (const bucket of buckets) {
    // Highest from `max` and lowest from `min`: never from `mean`, which hides a peak.
    if (bucket.max >= highest.value) highest = { value: bucket.max, at: bucket.from };
    if (bucket.min <= lowest.value) lowest = { value: bucket.min, at: bucket.from };
    // A running average: it cannot overflow where a sum of huge numbers could.
    rows += bucket.count;
    const weight = bucket.count / rows;
    average = average * (1 - weight) + bucket.mean * weight;
  }
  return {
    highest,
    lowest,
    average: Math.min(
      highest.value,
      Math.max(lowest.value, Number.isFinite(average) ? average : 0),
    ),
    dataFrom: first.from,
    lineParts: lineOf(buckets, start, end),
  };
}
