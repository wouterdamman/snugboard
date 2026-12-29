import assert from "node:assert/strict";
import { test } from "node:test";
import { ITEM_KINDS, kindOf, SAFETY_KINDS } from "../../../src/data/kinds.ts";
import { requiresDeliberateAction } from "../../../src/home/deliberate.ts";
import { entity } from "./support/snapshots.ts";

type Case = readonly [id: string, attributes: Record<string, unknown>, kind: string];

const CASES: readonly Case[] = [
  ["light.a", {}, "light"],
  ["light.a", { entity_id: ["light.b", "light.c"] }, "light_group"],
  ["switch.a", {}, "switch"],
  ["lock.a", {}, "lock"],
  ["alarm_control_panel.a", {}, "alarm_panel"],
  ["climate.a", {}, "climate"],
  ["media_player.a", {}, "media"],
  ["camera.a", {}, "camera"],
  ["fan.a", {}, "fan"],
  ["vacuum.a", {}, "vacuum"],
  ["valve.a", {}, "valve"],
  ["siren.a", {}, "siren"],
  // Covers: the harmless classes are `cover`, the entry points have their own kind.
  ["cover.a", { device_class: "blind" }, "cover"],
  ["cover.a", { device_class: "shutter" }, "cover"],
  ["cover.a", { device_class: "awning" }, "cover"],
  ["cover.a", { device_class: " Curtain " }, "cover"],
  ["cover.a", { device_class: "garage" }, "garage_door"],
  ["cover.a", { device_class: "gate" }, "gate"],
  ["cover.a", { device_class: "door" }, "door"],
  ["cover.a", { device_class: "window" }, "window"],
  // A cover without a class, with a class we do not know, or with a class that is no text.
  ["cover.a", {}, "other"],
  ["cover.a", { device_class: "teleporter" }, "other"],
  ["cover.a", { device_class: 5 }, "other"],
  // Binary sensors.
  ["binary_sensor.a", { device_class: "door" }, "door"],
  ["binary_sensor.a", { device_class: "opening" }, "door"],
  ["binary_sensor.a", { device_class: "garage_door" }, "garage_door"],
  ["binary_sensor.a", { device_class: "window" }, "window"],
  ["binary_sensor.a", { device_class: "motion" }, "motion"],
  ["binary_sensor.a", { device_class: "occupancy" }, "motion"],
  ["binary_sensor.a", { device_class: "presence" }, "motion"],
  ["binary_sensor.a", { device_class: "smoke" }, "smoke"],
  ["binary_sensor.a", { device_class: "carbon_monoxide" }, "co"],
  ["binary_sensor.a", { device_class: "gas" }, "gas"],
  ["binary_sensor.a", { device_class: "heat" }, "heat"],
  ["binary_sensor.a", { device_class: "moisture" }, "water_leak"],
  ["binary_sensor.a", { device_class: "battery" }, "battery"],
  // The traps: a binary `lock` is a report about a lock, never a lock. The rest goes to the fallback.
  ["binary_sensor.a", { device_class: "lock" }, "other"],
  ["binary_sensor.a", { device_class: "tamper" }, "other"],
  ["binary_sensor.a", {}, "other"],
  // Sensors need a unit that is one.
  ["sensor.a", { device_class: "temperature", unit_of_measurement: "\u00b0C" }, "temperature"],
  ["sensor.a", { device_class: "temperature", unit_of_measurement: "\u00b0F" }, "temperature"],
  ["sensor.a", { device_class: "temperature", unit_of_measurement: "K" }, "temperature"],
  ["sensor.a", { device_class: "temperature", unit_of_measurement: "C" }, "other"],
  ["sensor.a", { device_class: "temperature", unit_of_measurement: "<b>C</b>" }, "other"],
  ["sensor.a", { device_class: "temperature" }, "other"],
  ["sensor.a", { device_class: "temperature", unit_of_measurement: 5 }, "other"],
  ["sensor.a", { unit_of_measurement: "\u00b0C" }, "other"],
  ["sensor.a", { device_class: "humidity", unit_of_measurement: "%" }, "humidity"],
  ["sensor.a", { device_class: "humidity", unit_of_measurement: "ppm" }, "other"],
  ["sensor.a", { device_class: "battery", unit_of_measurement: "%" }, "battery"],
  // A sensor of class moisture is a percentage, and carbon_monoxide a measurement: never an alarm.
  ["sensor.a", { device_class: "moisture", unit_of_measurement: "%" }, "other"],
  ["sensor.a", { device_class: "carbon_monoxide", unit_of_measurement: "ppm" }, "other"],
  // Unknown domains are other, never a guess from a name.
  ["scene.a", {}, "other"],
  ["script.a", {}, "other"],
  ["input_boolean.a", {}, "other"],
  ["group.a", { entity_id: ["lock.front_door"] }, "other"],
  ["switch_garage_door.a", {}, "other"],
  ["sensor.smoke_alarm", {}, "other"],
  ["input_boolean.smoke_alarm", {}, "other"],
  ["script.unlock_front_door", {}, "other"],
  ["automation.open_garage_door", {}, "other"],
  ["button.front_door", {}, "other"],
  ["binary_sensor.front_door_lock", {}, "other"],
];

test("every domain and class gives the kind that the research names", () => {
  for (const [id, attributes, kind] of CASES) {
    assert.equal(kindOf(entity(id, "on", attributes)), kind, `${id} ${JSON.stringify(attributes)}`);
  }
});

test("a name never decides the kind", () => {
  const named = entity("switch.garage_door_lock", "on", {}, { name: "Front door lock" });
  assert.equal(kindOf(named), "switch");
  assert.equal(kindOf(entity("sensor.x", "5", {}, { name: "Smoke detector" })), "other");
});

test("an entity without a state has the kind of its domain, and a cover without one is other", () => {
  assert.equal(kindOf(entity("lock.a", "on", {}, { noState: true })), "lock");
  assert.equal(kindOf(entity("cover.a", "on", {}, { noState: true })), "other");
});

test("the domain is read as the deliberate rule reads it: no capitals, no spaces", () => {
  assert.equal(kindOf(entity(" Lock.a")), "lock");
  assert.equal(kindOf(entity("LOCK.a")), "lock");
});

test("the list of kinds has no repeats and holds every kind that is used", () => {
  assert.equal(new Set(ITEM_KINDS).size, ITEM_KINDS.length);
  for (const [, , kind] of CASES) assert.ok((ITEM_KINDS as readonly string[]).includes(kind), kind);
  for (const kind of SAFETY_KINDS)
    assert.ok((ITEM_KINDS as readonly string[]).includes(kind), kind);
});

test("a cover is kind cover exactly when the deliberate rule lets it through", () => {
  const classes = [
    undefined,
    "awning",
    "blind",
    "curtain",
    "damper",
    "shade",
    "shutter",
    "door",
    "garage",
    "gate",
    "window",
    "x",
  ];
  for (const deviceClass of classes) {
    const cover = entity(
      "cover.a",
      "open",
      deviceClass === undefined ? {} : { device_class: deviceClass },
    );
    const harmless = kindOf(cover) === "cover";
    assert.equal(
      requiresDeliberateAction(cover, () => undefined),
      !harmless,
      String(deviceClass),
    );
  }
});
