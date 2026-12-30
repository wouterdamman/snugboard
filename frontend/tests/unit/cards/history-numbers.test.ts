// The numbers of the history (contract 1.4 to 1.7, section 6): the line shows the averages with a
// break where buckets are missing, and the table shows the real highest and lowest with their time,
// from `max` and `min` of the buckets and never from the line. A longer period never shows a lower
// peak than a shorter one inside it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { lineOf, shareOf, summarize, usableBuckets } from "../../../src/cards/history/numbers.ts";
import { bucketsOf, type Row } from "../../../src/home/ha/history.ts";
import { parseDecimal } from "../../../src/home/text.ts";
import type { HistoryBucket } from "../../../src/home/types.ts";

const bucket = (from: number, to: number, mean: number, min = mean, max = mean, count = 1) =>
  ({ from, to, mean, min, max, count }) satisfies HistoryBucket;

test("the highest and the lowest come from max and min of the buckets, never from the averages", () => {
  const buckets = usableBuckets([
    bucket(0, 10, 20, 18, 22),
    bucket(10, 20, 21, 19, 29), // a peak of 29 inside an average of 21
    bucket(20, 30, 20, 11, 21), // a dip of 11 inside an average of 20
  ]);
  const summary = summarize(buckets, 0, 30);
  assert.ok(summary);
  assert.deepEqual(summary.highest, { value: 29, at: 10 });
  assert.deepEqual(summary.lowest, { value: 11, at: 20 });
  assert.notEqual(summary.highest.value, 21, "not the highest average");
});

test("a longer period can never show a lower peak than a shorter one inside it", () => {
  const HOUR = 3_600_000;
  const end = 40 * 24 * HOUR;
  const rows: Row[] = [];
  for (let h = 0; h < 40 * 24; h += 1) {
    // a quiet curve of about 20 degrees, and one short spike 3 hours before the end
    rows.push({ at: h * HOUR, value: String(20 + (h % 5) / 10) });
  }
  rows.push({ at: end - 3 * HOUR + 1, value: "31.5" });
  rows.push({ at: end - 5 * HOUR + 1, value: "9.5" });
  const sorted = rows.sort((a, b) => a.at - b.at);
  const periods = [
    { start: end - 24 * HOUR, count: 96 },
    { start: end - 7 * 24 * HOUR, count: 168 },
    { start: end - 30 * 24 * HOUR, count: 180 },
  ];
  const summaries = periods.map(({ start, count }) =>
    summarize(usableBuckets(bucketsOf(sorted, start, end, count, end, parseDecimal)), start, end),
  );
  for (const s of summaries) assert.ok(s);
  const [day, week, month] = summaries as NonNullable<(typeof summaries)[number]>[];
  assert.ok(day && week && month);
  assert.equal(day.highest.value, 31.5);
  assert.equal(day.lowest.value, 9.5);
  for (const longer of [week, month]) {
    assert.ok(longer.highest.value >= day.highest.value, "peak");
    assert.ok(longer.lowest.value <= day.lowest.value, "dip");
  }
  assert.ok(month.highest.value >= week.highest.value);
  assert.ok(month.lowest.value <= week.lowest.value);
});

test("a missing bucket breaks the line, and buckets that touch stay in one part", () => {
  const touching = usableBuckets([bucket(0, 10, 1), bucket(10, 20, 2), bucket(20, 30, 3)]);
  assert.equal(lineOf(touching, 0, 30).length, 1);
  const broken = usableBuckets([bucket(0, 10, 1), bucket(10, 20, 2), bucket(40, 50, 3)]);
  const parts = lineOf(broken, 0, 50);
  assert.equal(parts.length, 2, "a hole of two buckets is a break");
  assert.deepEqual(
    parts.map((part) => part.length),
    [2, 1],
  );
});

test("one bucket is one point, and equal values are a flat line in the middle", () => {
  const one = lineOf(usableBuckets([bucket(0, 10, 5)]), 0, 10);
  assert.deepEqual(one, [[{ x: 0.5, y: 0.5 }]]);
  const flat = lineOf(usableBuckets([bucket(0, 10, 7), bucket(10, 20, 7)]), 0, 20);
  assert.deepEqual(
    flat[0]?.map((p) => p.y),
    [0.5, 0.5],
  );
  const summary = summarize(usableBuckets([bucket(0, 10, 7), bucket(10, 20, 7)]), 0, 20);
  assert.equal(summary?.average, 7);
});

test("a short history sits at its place in the period, not stretched over all of it", () => {
  const part = lineOf(usableBuckets([bucket(900, 1000, 3), bucket(1000, 1100, 4)]), 0, 2000);
  assert.ok((part[0]?.[0]?.x ?? 0) > 0.4 && (part[0]?.[1]?.x ?? 1) < 0.6);
});

test("nothing: no buckets, or only unusable ones, is no summary", () => {
  assert.equal(summarize([], 0, 10), null);
  assert.deepEqual(lineOf([], 0, 10), []);
  assert.equal(usableBuckets(undefined).length, 0);
  assert.equal(usableBuckets("nope" as never).length, 0);
  assert.equal(summarize(usableBuckets([bucket(0, 10, Number.NaN)]), 0, 10), null);
});

test("NaN, Infinity, wrong types and impossible buckets are left out", () => {
  const raw = [
    bucket(0, 10, 1),
    bucket(Number.NaN, 10, 1),
    bucket(10, Number.POSITIVE_INFINITY, 1),
    bucket(10, 20, Number.NEGATIVE_INFINITY),
    bucket(10, 20, 1, Number.NaN, 2),
    bucket(10, 20, 1, 3, 2), // min above max
    bucket(30, 20, 1), // time goes back
    { from: "10", to: 20, mean: 1, min: 1, max: 1, count: 1 },
    null,
    42,
    bucket(20, 30, 2),
  ] as unknown as HistoryBucket[];
  const kept = usableBuckets(raw);
  assert.deepEqual(
    kept.map((b) => b.from),
    [0, 20],
  );
});

test("buckets in the wrong order are sorted, and a mean outside its extremes is held inside", () => {
  const kept = usableBuckets([bucket(20, 30, 3), bucket(0, 10, 99, 1, 2), bucket(10, 20, 2)]);
  assert.deepEqual(
    kept.map((b) => b.from),
    [0, 10, 20],
  );
  assert.equal(kept[0]?.mean, 2);
});

test("a count that is not a count weighs as one row", () => {
  const kept = usableBuckets([
    { ...bucket(0, 10, 10), count: Number.NaN },
    { ...bucket(10, 20, 20), count: -4 },
  ]);
  assert.deepEqual(
    kept.map((b) => b.count),
    [1, 1],
  );
  assert.equal(summarize(kept, 0, 20)?.average, 15);
});

test("huge and negative numbers stay finite and inside the picture", () => {
  const buckets = usableBuckets([
    bucket(0, 10, -1e308, -1e308, -1e308, 3),
    bucket(10, 20, 1e308, 1e308, 1e308, 5),
    bucket(20, 30, -5, -9, -1, 2),
  ]);
  const summary = summarize(buckets, 0, 30);
  assert.ok(summary);
  assert.equal(summary.highest.value, 1e308);
  assert.equal(summary.lowest.value, -1e308);
  assert.ok(Number.isFinite(summary.average));
  for (const part of summary.lineParts) {
    for (const p of part) {
      assert.ok(Number.isFinite(p.x) && p.x >= 0 && p.x <= 1, `x ${p.x}`);
      assert.ok(Number.isFinite(p.y) && p.y >= 0 && p.y <= 1, `y ${p.y}`);
    }
  }
  assert.equal(shareOf(Number.MAX_VALUE, -Number.MAX_VALUE, Number.MAX_VALUE), 1);
  assert.equal(shareOf(0, -Number.MAX_VALUE, Number.MAX_VALUE), 0.5);
  assert.equal(shareOf(3, 5, 5), 0.5, "no width");
});

// Changed: the average was weighed by the number of reports in a bucket (-1). A bucket is as long as
// another, so it counts as much: -2.
test("negative numbers: the lowest is the most negative, and the average is weighed by time", () => {
  const summary = summarize(
    usableBuckets([bucket(0, 10, -4, -6, -2, 1), bucket(10, 20, 0, -1, 1, 3)]),
    0,
    20,
  );
  assert.equal(summary?.lowest.value, -6);
  assert.equal(summary?.highest.value, 1);
  assert.equal(summary?.average, -2);
});

test("the extreme names the bucket that holds it, the latest when two are equal", () => {
  const summary = summarize(
    usableBuckets([bucket(0, 10, 5, 1, 9), bucket(10, 20, 5, 1, 9)]),
    0,
    20,
  );
  assert.equal(summary?.highest.at, 10);
  assert.equal(summary?.lowest.at, 10);
  assert.equal(summary?.dataFrom, 0);
});

test("a steady value is a line, and only a time without a value is a hole", () => {
  const rows: Row[] = [
    { at: 20, value: "21" },
    { at: 45, value: "unavailable" },
    { at: 72, value: "19" },
  ];
  const blocks = bucketsOf(rows, 0, 100, 10, 90, parseDecimal);
  // Changed: the block in which it went silent (40 to 50) and the one in which it came back (70 to
  // 80) were left out whole. They are there for the part that was known (5 and 8 of 10).
  assert.deepEqual(
    blocks.map((b) => [b.from, b.mean, b.count, b.known]),
    [
      [20, 21, 1, 10],
      [30, 21, 1, 10],
      [40, 21, 1, 5],
      [70, 19, 1, 8],
      [80, 19, 1, 10],
    ],
    "not before the first row, not while it was silent, not after now",
  );
  const summary = summarize(usableBuckets(blocks), 0, 100);
  assert.deepEqual(
    summary?.lineParts.map((part) => part.length),
    [3, 2],
  );
});

test("a value from before the period still holds at its start", () => {
  const blocks = bucketsOf([{ at: -50, value: "7" }], 0, 20, 2, 20, parseDecimal);
  assert.deepEqual(
    blocks.map((b) => b.mean),
    [7, 7],
  );
});
