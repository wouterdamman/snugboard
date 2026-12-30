// An honest history (second repair, M4 and L2): the average counts how long a value lasted and not
// how often it was reported, a stretch without data is said in words and is not drawn as measured, a
// door that never changed has 0 changes, the bars never pass 100 % and are bounded in number, and a
// day starts at midnight in the time zone of Home Assistant, also on the two days that the clock
// changes. The tablet here is in Auckland, so that a day that follows the tablet is wrong.
process.env.TZ = "Pacific/Auckland";

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  nextDay,
  sameDay,
  startOfDay,
  tabletZone,
  zoneName,
} from "../../../src/cards/history/days.ts";
import { renderBar } from "../../../src/cards/history/graph.ts";
import { holesOf, summarize, usableBuckets } from "../../../src/cards/history/numbers.ts";
import {
  changesOf,
  type Entry,
  MAX_PIECES,
  MAX_ROWS,
  rowsOf,
} from "../../../src/cards/history/spans.ts";
import { bucketsOf, type Row } from "../../../src/home/ha/history.ts";
import { parseDecimal } from "../../../src/home/text.ts";

const MINUTE = 60_000;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const AMS = "Europe/Amsterdam";

// ---------------------------------------------------------------------------
// M4: the average is weighted by how long a value lasted

test("23 hours at 10 and one hour at 30 with a report every minute: the average is 10.8, not 29.7", () => {
  const start = 0;
  const end = 24 * HOUR;
  const rows: Row[] = [{ at: 0, value: "10" }];
  for (let at = 23 * HOUR; at < end; at += MINUTE) rows.push({ at, value: "30" });
  // One bucket for the whole day, and 24 buckets of an hour: the same average.
  for (const count of [1, 24]) {
    const buckets = usableBuckets(bucketsOf(rows, start, end, count, end, parseDecimal));
    const average = summarize(buckets, start, end)?.average ?? Number.NaN;
    assert.ok(Math.abs(average - (23 * 10 + 30) / 24) < 1e-9, `${count} buckets: ${average}`);
  }
});

test("the average of a bucket is the average over time, with the real extremes", () => {
  // 20 until a quarter past, 40 until the half hour, 20 again: (15 * 20 + 15 * 40 + 30 * 20) / 60.
  const rows: Row[] = [
    { at: 0, value: "20" },
    { at: 15 * MINUTE, value: "40" },
    { at: 30 * MINUTE, value: "20" },
  ];
  const [bucket] = bucketsOf(rows, 0, HOUR, 1, HOUR, parseDecimal);
  assert.equal(bucket?.mean, 25);
  assert.deepEqual([bucket?.min, bucket?.max, bucket?.count, bucket?.known], [20, 40, 3, HOUR]);
});

test("a value that held from before the bucket counts in its extremes, and a quick row is no weight", () => {
  const rows: Row[] = [
    { at: -HOUR, value: "90" }, // holds until 10 minutes into the bucket
    { at: 10 * MINUTE, value: "20" },
  ];
  const [bucket] = bucketsOf(rows, 0, HOUR, 1, HOUR, parseDecimal);
  assert.equal(bucket?.max, 90, "the 90 held for 10 minutes of this hour");
  assert.equal(bucket?.count, 1, "one row was reported inside it");
  assert.ok(Math.abs((bucket?.mean ?? 0) - (10 * 90 + 50 * 20) / 60) < 1e-9);
});

test("time with no value is no part of any bucket: before the first row, while unavailable, after now", () => {
  const rows: Row[] = [
    { at: 20, value: "21" },
    { at: 45, value: "unavailable" },
    { at: 72, value: "19" },
  ];
  const blocks = bucketsOf(rows, 0, 100, 10, 90, parseDecimal);
  // The block where it went silent and the one where it came back are there for the part that was known.
  assert.deepEqual(
    blocks.map((b) => [b.from, b.known]),
    [
      [20, 10],
      [30, 10],
      [40, 5],
      [70, 8],
      [80, 10],
    ],
  );
});

test("an average weighs buckets by the time that was known, and a bucket that says nothing counts its length", () => {
  const buckets = usableBuckets([
    { from: 0, to: 100, mean: 10, min: 10, max: 10, count: 1 },
    { from: 100, to: 200, mean: 30, min: 30, max: 30, count: 500 },
    { from: 200, to: 300, mean: 50, min: 50, max: 50, count: 1, known: 100 },
  ]);
  assert.equal(summarize(buckets, 0, 300)?.average, 30, "500 reports weigh as much as one");
  const partial = usableBuckets([
    { from: 0, to: 100, mean: 10, min: 10, max: 10, count: 1, known: 25 },
    { from: 100, to: 200, mean: 30, min: 30, max: 30, count: 1, known: 75 },
  ]);
  assert.equal(summarize(partial, 0, 200)?.average, 25);
  const hostile = usableBuckets([
    { from: 0, to: 100, mean: 10, min: 10, max: 10, count: 1, known: Number.NaN },
    { from: 100, to: 200, mean: 30, min: 30, max: 30, count: 1, known: 1e9 },
    { from: 200, to: 300, mean: 50, min: 50, max: 50, count: 1, known: -5 },
  ]);
  assert.deepEqual(
    hostile.map((b) => b.known),
    [100, 100, 100],
    "a time that is not a time, too long or negative is the whole bucket",
  );
});

// ---------------------------------------------------------------------------
// M4: a stretch without data is said

test("the stretches without data are the holes between buckets and at the end, not the start", () => {
  const bucket = (from: number, to: number) => ({
    from,
    to,
    mean: 1,
    min: 1,
    max: 1,
    count: 1,
    known: to - from,
  });
  const buckets = [bucket(10, 20), bucket(20, 30), bucket(50, 60), bucket(60, 70)];
  assert.deepEqual(holesOf(buckets, 100), [
    { from: 30, to: 50 },
    { from: 70, to: 100 },
  ]);
  assert.deepEqual(holesOf(buckets, 75), [{ from: 30, to: 50 }], "less than a bucket from the end");
  assert.deepEqual(holesOf([], 100), []);
  assert.deepEqual(holesOf([bucket(0, 10), bucket(10, 20)], 20), []);
});

test("a source that was silent from 02:00 to 05:00 makes the hole between its buckets", () => {
  const rows: Row[] = [
    { at: 0, value: "20" },
    { at: 2 * HOUR, value: "unavailable" },
    { at: 5 * HOUR, value: "22" },
  ];
  const buckets = usableBuckets(bucketsOf(rows, 0, 8 * HOUR, 8, 8 * HOUR, parseDecimal));
  assert.deepEqual(holesOf(buckets, 8 * HOUR), [{ from: 2 * HOUR, to: 5 * HOUR }]);
  assert.equal(summarize(buckets, 0, 8 * HOUR)?.lineParts.length, 2, "the line breaks there too");
});

// ---------------------------------------------------------------------------
// L2: changes, and bars

const entry = (from: number, to: number, tone: Entry["tone"] = "idle"): Entry => ({
  from,
  to,
  meaning: "off",
  tone,
});

test("a door that never changed has 0 changes, and a state that came inside the period is one", () => {
  assert.equal(changesOf([entry(0, 100)], 0), 0);
  assert.equal(changesOf([], 0), 0);
  assert.equal(changesOf([entry(0, 40), entry(40, 100, "active")], 0), 1);
  assert.equal(changesOf([entry(30, 100)], 0), 1, "the data starts inside the period");
});

test("a bar never passes 100 % and a bar has a bound on its pieces", () => {
  const count = 5_000;
  const entries: Entry[] = Array.from({ length: count }, (_, i) =>
    entry(i * 10, (i + 1) * 10, i % 700 === 0 ? "active" : "idle"),
  );
  const rows = rowsOf(entries, 0, count * 10, "period");
  assert.equal(rows.length, 1);
  const pieces = rows[0]?.pieces ?? [];
  assert.ok(pieces.length <= MAX_PIECES, `${pieces.length} pieces`);
  assert.ok(pieces.length > 1);
  for (const piece of pieces) assert.ok(piece.x0 >= 0 && piece.x1 <= 1 && piece.x0 < piece.x1);
  // What matters stays: a short gap is not lost in the quantizing.
  const gap: Entry[] = [
    entry(0, 1_000_000),
    { from: 500_000, to: 500_001, meaning: "gap", tone: "gap" },
  ];
  const sorted = [entry(0, 500_000), gap[1] as Entry, entry(500_001, 1_000_000)];
  const many = Array.from({ length: 2000 }, (_, i) =>
    entry(1_000_000 + i, 1_000_001 + i, "active"),
  );
  const rowsWithGap = rowsOf([...sorted, ...many], 0, 1_002_000, "period");
  assert.ok(
    rowsWithGap[0]?.pieces.some((piece) => piece.tone === "gap"),
    "the short gap is still drawn",
  );
});

test("a piece at the very end of the bar stays inside the picture", () => {
  const row = { from: 0, to: 100, pieces: [{ x0: 0.9999, x1: 1, tone: "active" as const }] };
  const template = renderBar(row);
  const numbers = template.values.filter((value): value is string => typeof value === "string");
  // x and width of the piece, in the order of the template.
  const x = Number(numbers.find((_, i) => numbers[i + 1] !== undefined && i > 0) ?? "0");
  assert.ok(Number.isFinite(x));
  const sums = [] as number[];
  for (let i = 0; i + 1 < numbers.length; i += 1) {
    const a = Number(numbers[i]);
    const b = Number(numbers[i + 1]);
    if (Number.isFinite(a) && Number.isFinite(b)) sums.push(a + b);
  }
  assert.ok(
    sums.every((sum) => sum <= 1000.0001),
    `no piece reaches past 1000: ${sums.join(", ")}`,
  );
});

test("a period that is far too long gives at most MAX_ROWS bars", () => {
  const rows = rowsOf([entry(0, 100 * DAY)], 0, 100 * 365 * DAY, "day", AMS);
  assert.equal(rows.length, MAX_ROWS);
});

// ---------------------------------------------------------------------------
// L2: days in the time zone of Home Assistant

test("the zone of Home Assistant is used when Intl accepts it, and otherwise the tablet's", () => {
  assert.equal(zoneName(AMS), AMS);
  assert.equal(zoneName("UTC"), "UTC");
  for (const bad of [
    undefined,
    null,
    42,
    {},
    "",
    "Not/AZone",
    "x".repeat(200),
    "Europe/Amsterdam\u202e",
    "<b>",
  ]) {
    assert.equal(zoneName(bad), undefined, String(bad));
  }
  assert.equal(tabletZone(), "Pacific/Auckland");
});

test("a day starts at midnight in Amsterdam, however far the tablet is, with 23 and 25 hours on the two days", () => {
  const spring = Date.UTC(2026, 2, 28, 23, 0, 0); // 29 March 00:00 in Amsterdam, before the clock goes forward
  const autumn = Date.UTC(2026, 9, 24, 22, 0, 0); // 25 October 00:00, before the clock goes back
  const plain = Date.UTC(2026, 11, 28, 23, 0, 0); // 29 December 00:00
  assert.equal(startOfDay(spring + 5 * HOUR, AMS), spring);
  assert.equal(startOfDay(autumn + 24 * HOUR, AMS), autumn);
  assert.equal((nextDay(spring, AMS) - spring) / HOUR, 23);
  assert.equal((nextDay(autumn, AMS) - autumn) / HOUR, 25);
  assert.equal((nextDay(plain, AMS) - plain) / HOUR, 24);
  assert.equal(startOfDay(plain + 20 * HOUR + 59 * MINUTE, AMS), plain);
  // The tablet in Auckland has other days: it must not matter.
  assert.notEqual(startOfDay(plain + 5 * HOUR), plain);
  assert.ok(sameDay(plain, plain + 23 * HOUR + 59 * MINUTE, AMS));
  assert.ok(!sameDay(plain, plain + 24 * HOUR, AMS));
});

test("without a zone the days are the tablet's, and a half-hour zone and a far zone are exact", () => {
  const auckland = Date.UTC(2026, 11, 28, 11, 0, 0); // 29 December 00:00 NZDT (UTC+13)
  assert.equal(startOfDay(auckland + 3 * HOUR), auckland);
  const kolkata = Date.UTC(2026, 5, 1, 18, 30, 0) - DAY; // 1 June 00:00 at +05:30 is 31 May 18:30 UTC
  assert.equal(startOfDay(kolkata + 7 * HOUR, "Asia/Kolkata"), kolkata);
  const losAngeles = Date.UTC(2026, 10, 1, 7, 0, 0); // 1 November 00:00 PDT, the clock goes back that night
  assert.equal(startOfDay(losAngeles + 12 * HOUR, "America/Los_Angeles"), losAngeles);
  assert.equal((nextDay(losAngeles, "America/Los_Angeles") - losAngeles) / HOUR, 25);
});

test("seven days across the change of the clock are eight bars, each day once, 23 and 25 hours long", () => {
  const end = Date.UTC(2026, 2, 31, 10, 0, 0); // two days after the clock went forward in Amsterdam
  const start = end - 7 * DAY;
  const rows = rowsOf([entry(start, end)], start, end, "day", AMS);
  assert.equal(rows.length, 8);
  const hours = rows.map((row) => (row.to - row.from) / HOUR);
  assert.equal(hours.filter((h) => h === 23).length, 1);
  assert.ok(hours.every((h) => h === 23 || h === 24));
  for (let i = 1; i < rows.length; i += 1) assert.equal(rows[i]?.from, rows[i - 1]?.to);
});
