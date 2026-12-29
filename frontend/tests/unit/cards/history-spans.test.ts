// The spans of the history (contract 1.4 to 1.7, section 6): our words for a state through `meaning`,
// a period without a report as a gap in words that is never joined to its neighbours, newest first,
// at most 100, and a bar per calendar day where a day can have 23 or 25 hours.
process.env.TZ = "Europe/Amsterdam";

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  entriesOf,
  entryWord,
  LIST_LIMIT,
  listOf,
  nextDay,
  rowsOf,
  spanMeaning,
  startOfDay,
  usableSpans,
} from "../../../src/cards/history/spans.ts";
import { SwitchCard } from "../../../src/cards/items/switch-card.ts";
import type { Item } from "../../../src/data/types.ts";
import type { HistorySpan } from "../../../src/home/types.ts";
import { en } from "../../../src/i18n/en.ts";
import { nl } from "../../../src/i18n/nl.ts";
import { cardOf, entity } from "./support/card.ts";

const HOUR = 3_600_000;
const itemOf = (id: string, state = "on", attributes = {}): Item => {
  const item = cardOf(SwitchCard, entity(id, state, attributes)).currentItem();
  assert.ok(item);
  return item;
};
const span = (from: number, to: number, value: string, availability = "available") =>
  ({ from, to, value, availability }) as HistorySpan;

test("a state gets our word through meaning, in both languages", () => {
  const lamp = itemOf("light.lamp");
  const entries = entriesOf(lamp, [span(0, 10, "on"), span(10, 20, "off")], 0, 20);
  assert.deepEqual(
    entries.map((e) => entryWord(lamp, e, en)),
    ["On", "Off"],
  );
  assert.deepEqual(
    entries.map((e) => entryWord(lamp, e, nl)),
    [nl.cards.common.on, nl.cards.common.off],
  );
});

test("the words follow the kind: a lock, a door that is a sensor, motion", () => {
  const lock = itemOf("lock.front", "locked");
  assert.equal(spanMeaning(lock, "unlocked"), "unlocked");
  const door = itemOf("binary_sensor.door", "off", { device_class: "door" });
  assert.equal(spanMeaning(door, "on"), "open");
  assert.equal(spanMeaning(door, "off"), "closed");
  const motion = itemOf("binary_sensor.hall", "off", { device_class: "motion" });
  const [first] = entriesOf(motion, [span(0, 10, "on")], 0, 10);
  assert.ok(first);
  assert.equal(entryWord(motion, first, en), en.cards.motion.detected);
  const garage = itemOf("cover.garage", "closed", { device_class: "garage" });
  assert.equal(spanMeaning(garage, "closing"), "closing");
});

test("a text that has no word is 'Other state', never the text of the house", () => {
  const lamp = itemOf("light.lamp");
  for (const value of ["<b>on</b>", "ON", "locked", "", "x".repeat(300), "__proto__"]) {
    const [entry] = entriesOf(lamp, [span(0, 10, value)], 0, 10);
    assert.ok(entry, value);
    const word = entryWord(lamp, entry, en);
    assert.equal(word, en.cards.history.other, value);
    assert.equal(entry.tone, "other");
  }
  assert.equal(spanMeaning(lamp, 42), "unreported");
  assert.equal(spanMeaning(lamp, null), "unreported");
});

test("unavailable and unknown are a gap in words, never off or closed", () => {
  const lamp = itemOf("light.lamp");
  const entries = entriesOf(
    lamp,
    [span(0, 10, "on"), span(10, 20, "unavailable", "unavailable"), span(20, 30, "off")],
    0,
    30,
  );
  assert.deepEqual(
    entries.map((e) => entryWord(lamp, e, en)),
    ["On", en.cards.history.gap, "Off"],
  );
  assert.equal(entries[1]?.tone, "gap");
  // a lie about the availability does not hide the word
  const lied = entriesOf(lamp, [span(0, 10, "unknown", "available")], 0, 10);
  assert.equal(lied[0]?.meaning, "gap");
});

test("a hole between two spans is a gap of its own and the neighbours are not joined to it", () => {
  const lamp = itemOf("light.lamp");
  const entries = entriesOf(lamp, [span(0, 10_000, "on"), span(50_000, 60_000, "on")], 0, 60_000);
  assert.deepEqual(
    entries.map((e) => [e.from, e.to, e.meaning]),
    [
      [0, 10_000, "on"],
      [10_000, 50_000, "gap"],
      [50_000, 60_000, "on"],
    ],
  );
});

test("gaps that touch are one gap, and a rounding hole is no gap", () => {
  const lamp = itemOf("light.lamp");
  const merged = entriesOf(
    lamp,
    [span(0, 10_000, "unavailable", "unavailable"), span(20_000, 30_000, "unknown", "unknown")],
    0,
    30_000,
  );
  assert.deepEqual(
    merged.map((e) => [e.from, e.to, e.meaning]),
    [[0, 30_000, "gap"]],
  );
  const rounded = entriesOf(lamp, [span(0, 10_000, "on"), span(10_500, 20_000, "off")], 0, 20_000);
  assert.deepEqual(
    rounded.map((e) => e.meaning),
    ["on", "off"],
  );
});

test("a period that ends without a report ends in a gap, and the start of the data is not a gap", () => {
  const lamp = itemOf("light.lamp");
  const tail = entriesOf(lamp, [span(1_000_000, 2_000_000, "on")], 0, 3_000_000);
  assert.deepEqual(
    tail.map((e) => [e.from, e.to, e.meaning]),
    [
      [1_000_000, 2_000_000, "on"],
      [2_000_000, 3_000_000, "gap"],
    ],
    "no gap at the start: Home Assistant may keep less than the period",
  );
});

test("nothing: no spans is no entries", () => {
  const lamp = itemOf("light.lamp");
  assert.deepEqual(entriesOf(lamp, [], 0, 100), []);
  assert.deepEqual(entriesOf(lamp, undefined, 0, 100), []);
  assert.deepEqual(entriesOf(lamp, [span(0, 10, "on")], 100, 0), []);
});

test("unsorted, overlapping, outside and broken spans are put in order and cut", () => {
  const raw = [
    span(50, 80, "off"),
    span(0, 60, "on"), // overlaps the one above
    span(Number.NaN, 10, "on"),
    span(10, Number.POSITIVE_INFINITY, "on"),
    { from: 1, to: 2, value: 5, availability: "available" },
    null,
    span(-100, -50, "on"), // before the period
    span(200, 300, "on"), // after the period
    span(90, 90, "on"), // empty
  ] as unknown as HistorySpan[];
  const kept = usableSpans(raw, 0, 100);
  assert.deepEqual(
    kept.map((s) => [s.from, s.to, s.value]),
    [
      [0, 60, "on"],
      [60, 80, "off"],
    ],
  );
});

test("the list is newest first, at most 100, and says how many older ones are left out", () => {
  const lamp = itemOf("light.lamp");
  const spans = Array.from({ length: 150 }, (_, i) =>
    span(i * 10_000, (i + 1) * 10_000, i % 2 === 0 ? "on" : "off"),
  );
  const entries = entriesOf(lamp, spans, 0, 1_500_000);
  assert.equal(entries.length, 150);
  const { shown, leftOut } = listOf(entries);
  assert.equal(shown.length, LIST_LIMIT);
  assert.equal(leftOut, 50);
  assert.equal(shown[0]?.from, 149 * 10_000, "newest first");
  assert.equal(shown[99]?.from, 50 * 10_000);
  const few = listOf(entries.slice(0, 3));
  assert.equal(few.leftOut, 0);
  assert.equal(few.shown[0]?.from, 20_000);
});

test("a calendar day of the browser has 23 hours where the clock goes forward and 25 where it goes back", () => {
  const spring = new Date(2027, 2, 28).getTime();
  const autumn = new Date(2026, 9, 25).getTime();
  const plain = new Date(2026, 5, 10).getTime();
  assert.equal((nextDay(spring) - spring) / HOUR, 23);
  assert.equal((nextDay(autumn) - autumn) / HOUR, 25);
  assert.equal((nextDay(plain) - plain) / HOUR, 24);
  assert.equal(startOfDay(spring + 5 * HOUR), spring);
  assert.equal(startOfDay(autumn + 24 * HOUR), autumn);
});

test("the bar of a day follows the calendar: a 25-hour day is full with 25 hours, not 24", () => {
  const lamp = itemOf("light.lamp");
  const autumn = new Date(2026, 9, 25).getTime();
  const end = nextDay(autumn);
  const entries = entriesOf(lamp, [span(autumn, end, "on")], autumn, end);
  const rows = rowsOf(entries, autumn, end, "day");
  assert.equal(rows.length, 1);
  assert.equal(rows[0]?.to, end);
  assert.deepEqual(rows[0]?.pieces, [{ x0: 0, x1: 1, tone: "active" }]);
  // half of a 23-hour day is 11.5 hours
  const spring = new Date(2027, 2, 28).getTime();
  const springEnd = nextDay(spring);
  const half = entriesOf(lamp, [span(spring, spring + 11.5 * HOUR, "on")], spring, springEnd);
  const day = rowsOf(half, spring, springEnd, "day")[0];
  assert.equal(day?.pieces[0]?.x1, 0.5);
});

test("a week of bars: a row per calendar day, a partial first day, and a single bar for 24 hours", () => {
  const lamp = itemOf("light.lamp");
  const end = new Date(2026, 5, 10, 15).getTime();
  const start = end - 7 * 24 * HOUR;
  const entries = entriesOf(lamp, [span(start, end, "on")], start, end);
  const rows = rowsOf(entries, start, end, "day");
  assert.equal(rows.length, 8);
  assert.ok((rows[0]?.pieces[0]?.x0 ?? 0) > 0, "the first day starts after midnight");
  assert.ok((rows[7]?.pieces[0]?.x1 ?? 1) < 1, "the last day ends at the opening");
  assert.equal(rowsOf(entries, start, end, "period").length, 1);
  assert.deepEqual(rowsOf(entries, 10, 5, "day"), []);
});

test("a gap piece in a bar is a gap, not off", () => {
  const lamp = itemOf("light.lamp");
  const entries = entriesOf(
    lamp,
    [span(0, 40, "on"), span(40, 80, "unavailable", "unavailable"), span(80, 100, "off")],
    0,
    100,
  );
  const [row] = rowsOf(entries, 0, 100, "period");
  assert.deepEqual(
    row?.pieces.map((p) => p.tone),
    ["active", "gap", "idle"],
  );
});

test("a day bar has a limit, so that a period that is far too long cannot loop for ever", () => {
  const rows = rowsOf([], 0, 1e13, "day");
  assert.ok(rows.length <= 400);
});
