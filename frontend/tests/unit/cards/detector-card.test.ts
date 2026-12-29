// The detector card: smoke, CO, gas, heat and leak. Silence is never "Clear".
import assert from "node:assert/strict";
import { test } from "node:test";
import { DetectorCard } from "../../../src/cards/items/detector-card.ts";
import { en } from "../../../src/i18n/en.ts";
import { nl } from "../../../src/i18n/nl.ts";
import { entity, faceOf } from "./support/card.ts";

const KINDS = [
  ["smoke", "smoke"],
  ["carbon_monoxide", "co"],
  ["gas", "gas"],
  ["heat", "heat"],
  ["moisture", "leak"],
] as const;
const sensor = (deviceClass: string, state: string, attributes: Record<string, unknown> = {}) =>
  entity(`binary_sensor.${deviceClass}_test`, state, { device_class: deviceClass, ...attributes });

test("each kind: on is Detected as an alarm, off is Clear and idle", () => {
  for (const [deviceClass, icon] of KINDS) {
    const on = faceOf(DetectorCard, sensor(deviceClass, "on"));
    const off = faceOf(DetectorCard, sensor(deviceClass, "off"));
    assert.deepEqual([on.word, on.tone], ["Detected", "alarm"], deviceClass);
    assert.deepEqual([off.word, off.tone, off.icon], ["Clear", "idle", icon], deviceClass);
    assert.notEqual(on.icon, off.icon, deviceClass);
  }
});

test("the words are Dutch in Dutch", () => {
  assert.equal(
    faceOf(DetectorCard, sensor("smoke", "on"), { language: "nl" }).word,
    nl.cards.detector.detected,
  );
  assert.equal(
    faceOf(DetectorCard, sensor("smoke", "off"), { language: "nl" }).word,
    nl.cards.detector.clear,
  );
});

test("a silent detector is never Clear: Not reporting, with the tone attention", () => {
  for (const [deviceClass] of KINDS) {
    for (const state of ["unavailable", "unknown"]) {
      const face = faceOf(DetectorCard, sensor(deviceClass, state));
      assert.equal(face.word, en.notice.silent, `${deviceClass} ${state}`);
      assert.equal(face.tone, "attention", `${deviceClass} ${state}`);
    }
    const none = entity(
      `binary_sensor.${deviceClass}_test`,
      "off",
      { device_class: deviceClass },
      { noState: true },
    );
    assert.equal(faceOf(DetectorCard, none).word, en.notice.silent);
    // Without a state there is no device class, so the data layer calls it "other": no tone.
  }
});

test("a state that is not on or off is not drawn as clear", () => {
  for (const state of ["ON", "OFF", "clear", "detected", "0", "", "<b>off</b>", "__proto__"]) {
    const face = faceOf(DetectorCard, sensor("smoke", state));
    assert.equal(face.word, en.notice.silent, state);
  }
});

test("old data: a detection stays an alarm, and clear is not known now", () => {
  const stale = faceOf(DetectorCard, sensor("smoke", "on"), { freshness: "stale" });
  assert.deepEqual([stale.word, stale.tone], ["Detected", "alarm"]);
  const offline = faceOf(DetectorCard, sensor("smoke", "off"), {
    connection: "offline",
    freshness: "stale",
  });
  assert.deepEqual(
    [offline.word, offline.last, offline.detail, offline.tone],
    ["Not known now", "Clear", "Smoke detector", "idle"],
  );
});

test("no word claims safe or secure", () => {
  assert.doesNotMatch(JSON.stringify(en.cards.detector), /safe|secure/i);
  assert.doesNotMatch(JSON.stringify(nl.cards.detector), /veilig|beveiligd/i);
});

test("the card says what it detects, whatever the house calls the sensor", () => {
  // "Detected" on a sensor named "Sensor 3" must not leave a person guessing: smoke, gas or water?
  const words = (["smoke", "carbon_monoxide", "gas", "heat", "moisture"] as const).map((kind) => {
    const face = faceOf(
      DetectorCard,
      entity("binary_sensor.three", "on", { device_class: kind, friendly_name: "Sensor 3" }),
    );
    assert.equal(face.tone, "alarm");
    return face.detail;
  });
  assert.ok(words.every((word) => typeof word === "string" && word !== ""));
  assert.equal(new Set(words).size, words.length, "every hazard has its own word");
});
