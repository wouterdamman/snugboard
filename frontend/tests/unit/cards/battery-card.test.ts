// The battery card: percentage, "Low" at 20 % or less, the inverted binary sensor, and silence.
import assert from "node:assert/strict";
import { test } from "node:test";
import { BatteryCard, LOW_PERCENT, percentOf } from "../../../src/cards/items/battery-card.ts";
import { modelOf } from "../../../src/data/cache.ts";
import { en } from "../../../src/i18n/en.ts";
import { nl } from "../../../src/i18n/nl.ts";
import { snapshotOf } from "../data/support/snapshots.ts";
import { entity, faceOf } from "./support/card.ts";

const level = (state: string, extra: Record<string, unknown> = {}) =>
  entity("sensor.remote_battery", state, {
    device_class: "battery",
    unit_of_measurement: "%",
    ...extra,
  });
const binary = (state: string) =>
  entity("binary_sensor.remote_battery", state, { device_class: "battery" });

test("the limit is 20 %, and 20 is low", () => {
  assert.equal(LOW_PERCENT, 20);
  for (const value of ["0", "1", "19", "20", "20.0", "20.4"]) {
    const face = faceOf(BatteryCard, level(value));
    assert.deepEqual([face.word, face.tone], ["Low", "attention"], value);
  }
  for (const value of ["20.5", "21", "55", "100"]) {
    const face = faceOf(BatteryCard, level(value));
    assert.deepEqual([face.word, face.tone], ["Not low", "idle"], value);
  }
});

test("the percentage is the detail, and low has another icon than not low", () => {
  assert.equal(faceOf(BatteryCard, level("55")).detail, "55%");
  assert.notEqual(faceOf(BatteryCard, level("10")).icon, faceOf(BatteryCard, level("55")).icon);
});

test("the binary sensor is inverted: on is low, off is not low", () => {
  assert.deepEqual(
    [faceOf(BatteryCard, binary("on")).word, faceOf(BatteryCard, binary("on")).tone],
    ["Low", "attention"],
  );
  assert.deepEqual(
    [faceOf(BatteryCard, binary("off")).word, faceOf(BatteryCard, binary("off")).tone],
    ["Not low", "idle"],
  );
  assert.equal(faceOf(BatteryCard, binary("on")).detail, undefined);
});

test("the words are Dutch in Dutch", () => {
  assert.equal(faceOf(BatteryCard, level("5"), { language: "nl" }).word, nl.cards.battery.low);
  assert.equal(faceOf(BatteryCard, level("50"), { language: "nl" }).word, nl.cards.battery.notLow);
});

test("a silent battery is never full or fine: it says 'Not reporting'", () => {
  for (const state of ["unavailable", "unknown"]) {
    for (const make of [level, binary]) {
      const face = faceOf(BatteryCard, make(state));
      assert.equal(face.word, en.notice.silent, state);
      assert.equal(face.detail, undefined);
    }
  }
  assert.equal(
    faceOf(BatteryCard, entity("sensor.remote_battery", "50", {}, { noState: true })).word,
    en.notice.silent,
  );
});

test("a state that is not a percentage from 0 to 100 is not reported", () => {
  for (const state of [
    "NaN",
    "1e2",
    "0x10",
    "",
    " ",
    "-1",
    "100.5",
    "101",
    "5%",
    "<b>5</b>",
    "full",
    "9".repeat(30),
    "Infinity",
  ]) {
    assert.equal(faceOf(BatteryCard, level(state)).word, en.notice.silent, JSON.stringify(state));
  }
  const home = snapshotOf({ entities: [level("55")], freshness: "live" });
  const item = modelOf(home).items.get("sensor.remote_battery");
  assert.equal(item === undefined ? null : percentOf(item), 55);
});

test("a binary battery sensor with another state is not drawn", () => {
  for (const state of ["ON", "low", "1", "open"]) {
    assert.equal(faceOf(BatteryCard, binary(state)).word, en.notice.silent, state);
  }
});

test("a low battery stays low and loud on old data", () => {
  const face = faceOf(BatteryCard, level("10"), { freshness: "stale" });
  assert.deepEqual([face.word, face.tone], ["Low", "attention"]);
});

test("the word and the number never disagree: what is shown is what is judged", () => {
  for (let tenth = 190; tenth <= 220; tenth += 1) {
    const face = faceOf(BatteryCard, level(String(tenth / 10)));
    const shown = Number(face.detail?.replace("%", ""));
    assert.equal(face.word, shown <= LOW_PERCENT ? "Low" : "Not low", `${tenth / 10}`);
  }
});
