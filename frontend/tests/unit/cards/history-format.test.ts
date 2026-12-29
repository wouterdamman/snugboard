// The small pure parts of the history pop-up: the periods, which items have a history, numbers,
// durations, units and the path of the line.
process.env.TZ = "Europe/Amsterdam";

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  formatDay,
  formatDuration,
  formatValue,
  formatWithUnit,
  UNIT_LIMIT,
  unitText,
} from "../../../src/cards/history/format.ts";
import { fixed, pathOf } from "../../../src/cards/history/graph.ts";
import {
  PERIOD_BUCKETS,
  PERIOD_IDS,
  PERIOD_MS,
  periodRange,
  shapeOf,
} from "../../../src/cards/history/periods.ts";
import { HISTORY_KINDS } from "../../../src/cards/history-event.ts";
import { kindOf } from "../../../src/data/kinds.ts";
import { entity } from "./support/card.ts";

const HOUR = 3_600_000;

test("every period ends at the moment the pop-up opened, so a longer one contains a shorter one", () => {
  const opened = 1_800_000_000_000;
  const ranges = PERIOD_IDS.map((id) => periodRange(opened, id));
  for (const range of ranges) assert.equal(range.end, opened);
  assert.deepEqual(
    ranges.map((r) => (r.end - r.start) / HOUR),
    [24, 168, 720],
  );
  for (let i = 1; i < ranges.length; i += 1) {
    assert.ok((ranges[i]?.start ?? 0) < (ranges[i - 1]?.start ?? 0));
  }
  assert.deepEqual(Object.keys(PERIOD_MS), Object.keys(PERIOD_BUCKETS));
  for (const count of Object.values(PERIOD_BUCKETS)) assert.ok(count >= 1 && count <= 500);
});

test("the shape of the history follows the kind and the domain", () => {
  const shape = (id: string, attributes = {}) =>
    shapeOf({ kind: kindOf(entity(id, "on", attributes)), entity: entity(id, "on", attributes) });
  assert.equal(shape("light.a"), "spans");
  assert.equal(shape("switch.a"), "spans");
  assert.equal(shape("lock.a"), "spans");
  assert.equal(shape("cover.a", { device_class: "garage" }), "spans");
  assert.equal(shape("binary_sensor.a", { device_class: "door" }), "spans");
  assert.equal(shape("binary_sensor.a", { device_class: "motion" }), "spans");
  assert.equal(
    shape("sensor.a", { device_class: "temperature", unit_of_measurement: "°C" }),
    "numeric",
  );
  assert.equal(
    shape("sensor.a", { device_class: "humidity", unit_of_measurement: "%" }),
    "numeric",
  );
  assert.equal(shape("sensor.a", { device_class: "battery", unit_of_measurement: "%" }), "numeric");
  assert.equal(shape("binary_sensor.a", { device_class: "battery" }), "spans");
  assert.equal(shape("valve.a"), null);
  assert.equal(shape("siren.a"), null);
  assert.equal(shape("alarm_control_panel.a"), null);
  assert.equal(shape("climate.a"), null);
  assert.equal(HISTORY_KINDS.length, 12);
});

test("values: one digit when it needs one, an exponent when it is huge, a dash when it is not a number", () => {
  assert.equal(formatValue("en", 21.5), "21.5");
  assert.equal(formatValue("en", 21), "21");
  assert.equal(formatValue("en", 21.04), "21");
  assert.equal(formatValue("nl", 21.5), "21,5");
  assert.equal(formatValue("en", -0.04), "0");
  assert.equal(formatValue("en", 1e308), "1.00e308");
  assert.equal(formatValue("en", -2.5e12), "-2.50e12");
  for (const bad of [
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    "5" as never,
    null as never,
  ]) {
    assert.equal(formatValue("en", bad), "\u2013");
  }
  assert.equal(formatWithUnit("en", 21.5, "\u00b0C"), "21.5 \u00b0C");
  assert.equal(formatWithUnit("en", 21.5, ""), "21.5");
});

test("a unit is hostile text: cleaned, cut, and empty when it is not a text", () => {
  assert.equal(unitText("\u00b0C"), "\u00b0C");
  assert.equal(unitText(42), "");
  assert.equal(unitText(null), "");
  assert.equal(unitText("\u202e\u200b"), "");
  assert.equal(unitText("<img src=x onerror=1>"), "<img src=x o\u2026");
  assert.ok(Array.from(unitText("\u{1F600}".repeat(50))).length <= UNIT_LIMIT + 1);
});

test("durations in our own words, two units at most", () => {
  assert.equal(formatDuration("en", 10_000), "under a minute");
  assert.equal(formatDuration("en", 5 * 60_000), "5 min");
  assert.equal(formatDuration("en", 3 * HOUR + 20 * 60_000), "3 h 20 min");
  assert.equal(formatDuration("en", 3 * HOUR), "3 h");
  assert.equal(formatDuration("en", 2 * 24 * HOUR + 3 * HOUR + 59 * 60_000), "2 d 3 h");
  assert.equal(formatDuration("nl", 3 * HOUR + 20 * 60_000), "3 u 20 min");
  assert.equal(formatDuration("nl", 1000), "minder dan een minuut");
  for (const bad of [Number.NaN, -5, Number.POSITIVE_INFINITY, "x" as never]) {
    assert.equal(formatDuration("en", bad), "\u2013");
  }
});

test("a day in the calendar of the browser, and a dash for a time that is not one", () => {
  assert.match(formatDay("en", new Date(2026, 5, 10).getTime()), /Wed/);
  assert.match(formatDay("nl", new Date(2026, 5, 10).getTime()), /wo/);
  assert.equal(formatDay("en", Number.NaN), "\u2013");
  // the year is said unless the clock shows it is this year, or when the clock is not known
  const june = new Date(2026, 5, 10).getTime();
  const january = new Date(2027, 0, 5).getTime();
  assert.doesNotMatch(formatDay("en", june, undefined, june), /2026/);
  assert.match(formatDay("en", june, undefined, january), /2026/);
  assert.match(formatDay("nl", june, undefined, null), /2026/);
  assert.match(formatDay("en", june), /2026/);
  assert.equal(formatDay("hostile<lang>", 0).length > 0, true);
});

test("the numbers of a picture are finite, and the path is made of numbers and two letters", () => {
  assert.equal(fixed(1.23456), "1.23");
  assert.equal(fixed(Number.NaN), "0");
  assert.equal(fixed(Number.POSITIVE_INFINITY), "0");
  const path = pathOf([
    { x: 0, y: 0 },
    { x: 0.5, y: 1 },
    { x: 1, y: 0.5 },
  ]);
  assert.match(path, /^M[\d. ]+( L[\d. ]+)*$/);
  assert.ok(!/NaN|Infinity|e\+|undefined/.test(path));
  assert.ok(!/NaN|Infinity/.test(pathOf([{ x: Number.NaN, y: Number.POSITIVE_INFINITY }])));
});
