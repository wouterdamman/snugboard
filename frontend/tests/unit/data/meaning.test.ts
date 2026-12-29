import assert from "node:assert/strict";
import { test } from "node:test";
import { meaning } from "../../../src/data/meaning.ts";
import { buildHome } from "../../../src/data/model.ts";
import type { Entity } from "../../../src/home/types.ts";
import { entity, snapshotOf } from "./support/snapshots.ts";

/** What the model says about one entity. */
function wordFor(subject: Entity): string {
  const item = buildHome(snapshotOf({ entities: [subject] })).items.get(subject.id);
  assert.ok(item);
  return meaning(item);
}

const word = (id: string, value: string, attributes: Record<string, unknown> = {}) =>
  wordFor(entity(id, value, attributes));

test("lights, switches and fans say on and off", () => {
  for (const id of ["light.a", "switch.a", "fan.a", "siren.a"]) {
    assert.equal(word(id, "on"), "on", id);
    assert.equal(word(id, "off"), "off", id);
  }
});

test("a door or a window sensor is open when it is on, a cover has its own words", () => {
  for (const deviceClass of ["door", "window", "garage_door", "opening"]) {
    assert.equal(word("binary_sensor.a", "on", { device_class: deviceClass }), "open", deviceClass);
    assert.equal(
      word("binary_sensor.a", "off", { device_class: deviceClass }),
      "closed",
      deviceClass,
    );
  }
  for (const state of ["open", "closed", "opening", "closing"]) {
    assert.equal(word("cover.a", state, { device_class: "garage" }), state);
    assert.equal(word("cover.a", state), state, "a cover without a class has the cover words too");
  }
  // A cover is not a binary sensor: "on" is not a cover state.
  assert.equal(word("cover.a", "on", { device_class: "garage" }), "unreported");
});

test("smoke, carbon monoxide, gas, heat, leaks and motion are detected or clear", () => {
  for (const deviceClass of ["smoke", "carbon_monoxide", "gas", "heat", "moisture", "motion"]) {
    assert.equal(
      word("binary_sensor.a", "on", { device_class: deviceClass }),
      "detected",
      deviceClass,
    );
    assert.equal(
      word("binary_sensor.a", "off", { device_class: deviceClass }),
      "clear",
      deviceClass,
    );
  }
});

test("a binary battery sensor is low when it is on", () => {
  assert.equal(word("binary_sensor.a", "on", { device_class: "battery" }), "low");
  assert.equal(word("binary_sensor.a", "off", { device_class: "battery" }), "ok");
});

test("a binary sensor of class lock says on and off, never locked", () => {
  assert.equal(word("binary_sensor.a", "on", { device_class: "lock" }), "on");
  assert.equal(word("binary_sensor.a", "off", { device_class: "lock" }), "off");
});

test("a lock says what Home Assistant says", () => {
  for (const state of ["locked", "unlocked", "locking", "unlocking", "jammed", "open", "opening"]) {
    assert.equal(word("lock.a", state), state);
  }
});

test("an alarm panel says its mode, and pending and arming are not armed", () => {
  for (const state of [
    "disarmed",
    "armed_home",
    "armed_away",
    "armed_night",
    "armed_vacation",
    "armed_custom_bypass",
    "pending",
    "arming",
    "disarming",
    "triggered",
  ]) {
    assert.equal(word("alarm_control_panel.a", state), state);
  }
});

test("a measurement has the word value, and only when it is a number", () => {
  const temperature = { device_class: "temperature", unit_of_measurement: "\u00b0C" };
  assert.equal(word("sensor.a", "21.5", temperature), "value");
  for (const text of ["NaN", "1e3", "", "on", "0x10"]) {
    assert.equal(word("sensor.a", text, temperature), "unreported", text);
  }
  assert.equal(
    word("sensor.a", "50", { device_class: "battery", unit_of_measurement: "%" }),
    "value",
  );
  // A sensor of an unknown class says nothing, also with a number in it.
  assert.equal(word("sensor.a", "5"), "unreported");
});

test("a silent or missing item is unreported, never clear, closed, locked, ok or off", () => {
  const subjects: [string, Record<string, unknown>, string][] = [
    ["binary_sensor.a", { device_class: "smoke" }, "clear"],
    ["binary_sensor.a", { device_class: "door" }, "closed"],
    ["binary_sensor.a", { device_class: "battery" }, "ok"],
    ["lock.a", {}, "locked"],
    ["cover.a", { device_class: "garage" }, "closed"],
    ["light.a", {}, "off"],
    ["alarm_control_panel.a", {}, "disarmed"],
  ];
  for (const [id, attributes] of subjects) {
    for (const value of ["unavailable", "unknown"]) {
      assert.equal(word(id, value, attributes), "unreported", `${id} ${value}`);
    }
    assert.equal(
      wordFor(entity(id, "on", attributes, { noState: true })),
      "unreported",
      `${id} without a state`,
    );
  }
});

test("a text that Home Assistant does not define for that kind is unreported", () => {
  const texts = [
    "__proto__",
    "constructor",
    "toString",
    "hasOwnProperty",
    "On",
    " on",
    "on ",
    "ON",
    "locked\u0000",
    "x".repeat(10_000),
  ];
  for (const text of texts) {
    for (const [id, attributes] of [
      ["light.a", {}],
      ["lock.a", {}],
      ["binary_sensor.a", { device_class: "smoke" }],
      ["cover.a", { device_class: "garage" }],
      ["alarm_control_panel.a", {}],
      ["climate.a", {}],
    ] as const) {
      assert.equal(
        word(id, text, attributes),
        "unreported",
        `${id} ${JSON.stringify(text.slice(0, 12))}`,
      );
    }
  }
  // Other domains have no words at all.
  assert.equal(word("scene.a", "2026-01-01T00:00:00+00:00"), "unreported");
  assert.equal(word("group.a", "on", { entity_id: [] }), "unreported");
});

test("climate, media, camera and vacuum use the states of Home Assistant", () => {
  assert.equal(word("climate.a", "heat_cool"), "heat_cool");
  assert.equal(word("media_player.a", "playing"), "playing");
  assert.equal(word("camera.a", "recording"), "recording");
  assert.equal(word("vacuum.a", "error"), "error");
});
