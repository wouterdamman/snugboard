import assert from "node:assert/strict";
import { test } from "node:test";
import { summariseRoom, switchableLights } from "../../../src/cards/room-state.ts";
import { scenes, snapshotOf } from "../../browser/design/preview-data.ts";

const expected: Record<string, string> = {
  on: "on",
  off: "off",
  attention: "attention",
  alarm: "alarm",
  unavailable: "unavailable",
  loading: "loading",
  empty: "empty",
  stale: "on",
  offline: "on",
  hostile: "off",
};

test("every scene gives the state its name says", () => {
  for (const scene of scenes()) {
    const summary = summariseRoom(scene.home, scene.areaId);
    assert.equal(summary.state, expected[scene.id], scene.id);
  }
});

test("an alarm wins over everything else in the room", () => {
  const home = snapshotOf({
    states: { "binary_sensor.hall_smoke": "on", "light.hall": "on" },
  });
  assert.equal(summariseRoom(home, "hall").state, "alarm");
});

test("a missing snapshot is loading and a missing area is empty", () => {
  assert.equal(summariseRoom(undefined, "kitchen").state, "loading");
  assert.equal(summariseRoom(snapshotOf(), "no-such-area").state, "empty");
});

test("temperature and humidity come from the sensors the area names", () => {
  const summary = summariseRoom(snapshotOf(), "living-room");
  assert.equal(typeof summary.temperature, "number");
  assert.equal(typeof summary.humidity, "number");
  assert.equal(summariseRoom(snapshotOf(), "hall").temperature, null);
});

test("only lights can be switched from a tile", () => {
  for (const scene of scenes()) {
    const summary = summariseRoom(scene.home, scene.areaId);
    for (const id of switchableLights(summary)) assert.match(id, /^light\./);
  }
  const garage = summariseRoom(snapshotOf(), "garage");
  assert.ok(!garage.lightIds.some((id) => id.startsWith("cover.") || id.startsWith("lock.")));
});

test("the hostile name stays plain text data", () => {
  const scene = scenes().find((s) => s.id === "hostile");
  assert.ok(scene);
  const summary = summariseRoom(scene.home, scene.areaId);
  assert.match(summary.name, /<img/);
});

test("a hidden smoke detector that goes off still raises the alarm", () => {
  const home = snapshotOf({
    states: { "binary_sensor.hall_smoke": "on" },
    hidden: ["binary_sensor.hall_smoke"],
  });
  assert.equal(summariseRoom(home, "hall").state, "alarm");
});

test("a water leak raises the alarm", () => {
  const home = snapshotOf({ states: { "binary_sensor.bathroom_water_leak": "on" } });
  assert.equal(summariseRoom(home, "bathroom").state, "alarm");
});

test("a safety sensor that is unavailable or unknown asks to check the sensor", () => {
  for (const value of ["unavailable", "unknown"]) {
    for (const id of ["binary_sensor.hall_smoke", "binary_sensor.front_door"]) {
      const summary = summariseRoom(snapshotOf({ states: { [id]: value } }), "hall");
      assert.equal(summary.state, "attention", `${id} ${value}`);
      assert.equal(summary.attention, "sensor", `${id} ${value}`);
    }
  }
  const garage = summariseRoom(
    snapshotOf({ states: { "binary_sensor.bedroom_1_window": "unavailable" } }),
    "bedroom-1",
  );
  assert.equal(garage.attention, "sensor");
});

test("an open window says open, not check sensor", () => {
  const summary = summariseRoom(snapshotOf(), "bedroom-1");
  assert.equal(summary.state, "attention");
  assert.equal(summary.attention, "open");
});
