import assert from "node:assert/strict";
import { test } from "node:test";
import { createSmallHouse } from "../../../demo/houses/small.ts";
import {
  HUMIDITY_LIMITS,
  summariseRoom,
  switchableLights,
  TEMPERATURE_LIMITS,
} from "../../../src/cards/room-state.ts";
import type { Entity, HomeSnapshot } from "../../../src/home/types.ts";
import { scenes, snapshotOf } from "../../browser/design/preview-data.ts";
import { area, entity, snapshotOf as modelHome } from "../data/support/snapshots.ts";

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

// Fable's review of wave A, M2: text that is not a state of the sensor claims nothing either.
test("a watched sensor with text that is not a state asks to check the sensor", () => {
  for (const value of [
    "",
    " ",
    "OFF",
    "Off",
    "off ",
    "0",
    "false",
    "none",
    "closed",
    "__proto__",
  ]) {
    for (const id of ["binary_sensor.hall_smoke", "binary_sensor.front_door"]) {
      const summary = summariseRoom(snapshotOf({ states: { [id]: value } }), "hall");
      assert.equal(summary.state, "attention", `${id} ${JSON.stringify(value)}`);
      assert.equal(summary.attention, "sensor", `${id} ${JSON.stringify(value)}`);
    }
  }
});

test("a watched sensor that has no state at all asks to check the sensor", () => {
  const home = snapshotOf({ states: { "light.hall": "off" } });
  for (const id of ["binary_sensor.hall_smoke", "binary_sensor.front_door"]) {
    const sensor = home.entities.get(id);
    assert.ok(sensor);
    // Its class is an attribute of the state, so nothing says any more what it watches.
    const entities = new Map(home.entities).set(id, { ...sensor, state: null });
    const summary = summariseRoom({ ...home, entities }, "hall");
    assert.equal(summary.state, "attention", id);
    assert.equal(summary.attention, "sensor", id);
  }
});

test("an open window says open, not check sensor", () => {
  const summary = summariseRoom(snapshotOf(), "bedroom-1");
  assert.equal(summary.state, "attention");
  assert.equal(summary.attention, "open");
});

/** The living room with these two raw states in its temperature and humidity sensors. */
function measured(temperature: string, humidity: string) {
  const area = snapshotOf().areas.get("living-room");
  assert.ok(area?.temperatureEntityId && area.humidityEntityId);
  return summariseRoom(
    snapshotOf({
      states: { [area.temperatureEntityId]: temperature, [area.humidityEntityId]: humidity },
    }),
    "living-room",
  );
}

test("a sensor state that is not a plain number gives no value", () => {
  for (const text of [
    "",
    " ",
    "0x1F",
    "0b11",
    "1e3",
    "1e308",
    "Infinity",
    "NaN",
    "21,5",
    "21.",
    ".5",
    " 21.5",
    "21.5\n",
    "\u0662\u0661",
    "on",
    "0".repeat(100000),
  ]) {
    const summary = measured(text, text);
    const shown = JSON.stringify(text.slice(0, 20));
    assert.equal(summary.temperature, null, `temperature ${shown}`);
    assert.equal(summary.humidity, null, `humidity ${shown}`);
  }
});

test("a value outside the limits gives no value, and the limits themselves are fine", () => {
  assert.equal(measured("-5.5", "0").temperature, -5.5);
  assert.equal(measured("+21", "48.6").humidity, 48.6);
  const { min, max } = TEMPERATURE_LIMITS;
  assert.equal(measured(`${min}`, "50").temperature, min);
  assert.equal(measured(`${max}`, "50").temperature, max);
  assert.equal(measured(`${min - 0.1}`, "50").temperature, null);
  assert.equal(measured(`${max + 0.1}`, "50").temperature, null);
  assert.equal(measured("20", `${HUMIDITY_LIMITS.min}`).humidity, 0);
  assert.equal(measured("20", `${HUMIDITY_LIMITS.max}`).humidity, 100);
  assert.equal(measured("20", "-5").humidity, null);
  assert.equal(measured("20", "100.1").humidity, null);
});

test("a light that is unavailable gets no call and is counted", () => {
  // The living room has a lamp and a light group.
  const whole = summariseRoom(snapshotOf(), "living-room");
  assert.equal(whole.lightsUnavailable, 0);
  assert.ok(whole.lightIds.length > 1);
  const [first] = whole.lightIds as [string];
  const summary = summariseRoom(snapshotOf({ states: { [first]: "unavailable" } }), "living-room");
  assert.equal(summary.lightsUnavailable, 1);
  assert.ok(!switchableLights(summary).includes(first));
  assert.equal(switchableLights(summary).length, whole.lightIds.length - 1);
  // "unknown" only means that the state was never reported: such a light still takes a call.
  const unknown = summariseRoom(snapshotOf({ states: { [first]: "unknown" } }), "living-room");
  assert.equal(unknown.lightsUnavailable, 0);
  assert.ok(switchableLights(unknown).includes(first));
});

test("a room whose lights are all silent is not Off", () => {
  for (const value of ["unavailable", "unknown"]) {
    const summary = summariseRoom(
      snapshotOf({ states: { "light.kitchen_counter": value } }),
      "kitchen",
    );
    assert.equal(summary.state, "unavailable", value);
  }
});

test("a room whose lights say text that is not a state is not Off", () => {
  const states = { "light.kitchen_counter": "OFF" };
  assert.equal(summariseRoom(snapshotOf({ states }), "kitchen").state, "unavailable");
});

test("the name of a room is cleaned and cut before a tile sees it", () => {
  const home = snapshotOf({
    renameArea: { areaId: "kitchen", name: `Kit\u202Echen\u200b ${"x".repeat(200)}` },
  });
  const { name } = summariseRoom(home, "kitchen");
  assert.ok(name.startsWith("Kitchen x"));
  assert.ok(!/[\u202e\u200b]/.test(name));
  assert.ok(Array.from(name).length <= 80);
});

test("a temperature sensor with a unit that is not one gives no temperature", () => {
  const home = snapshotOf();
  const area = home.areas.get("living-room");
  assert.ok(area?.temperatureEntityId);
  const sensor = home.entities.get(area.temperatureEntityId);
  assert.ok(sensor?.state);
  const attributes = new Map(sensor.state.attributes);
  attributes.set("unit_of_measurement", "<b>C</b>");
  const entities = new Map(home.entities);
  entities.set(sensor.id, { ...sensor, state: { ...sensor.state, attributes } });
  assert.equal(summariseRoom({ ...home, entities }, "living-room").temperature, null);
  assert.equal(typeof summariseRoom(home, "living-room").temperature, "number");
});

test("tiles of one snapshot share one model, and a new snapshot keeps the unchanged rooms", () => {
  const home = snapshotOf();
  const first = summariseRoom(home, "living-room");
  assert.deepEqual(summariseRoom(home, "living-room"), first);
  const next = snapshotOf({ states: { "light.kitchen_counter": "on" } });
  assert.deepEqual(summariseRoom(next, "living-room"), first);
  assert.equal(summariseRoom(next, "kitchen").lightsOn, 1);
});

test("the tile of the small house shows its temperature and humidity", () => {
  const house = createSmallHouse();
  const byId = <T extends { readonly id: string }>(list: readonly T[]) =>
    new Map(list.map((entry): [string, T] => [entry.id, entry]));
  const summary = summariseRoom(
    {
      ...snapshotOf(),
      floors: byId(house.floors),
      areas: byId(house.areas),
      devices: byId(house.devices),
      entities: byId(house.entities),
    },
    "living-room",
  );
  assert.equal(summary.temperature, 21.5);
  assert.equal(summary.humidity, 48);
});

// ---------------------------------------------------------------------------
// A binary sensor that is unavailable and has no class could be the smoke detector. Home
// Assistant keeps the device class of an unavailable entity when its registry knows one; when it
// knows none, the sensor arrives without one (contract 1.2, section 5).

function roomWith(...entities: Entity[]) {
  return summariseRoom(
    modelHome({ areas: [area("r")], entities: entities.map((e) => ({ ...e, areaId: "r" })) }),
    "r",
  );
}
const lamp = (value = "off") => entity("light.lamp", value);

test("a visible binary sensor that is unavailable and has no class counts as not reporting", () => {
  for (const attributes of [
    {},
    { device_class: null },
    { device_class: "" },
    { device_class: 5 },
  ]) {
    const summary = roomWith(lamp(), entity("binary_sensor.s", "unavailable", attributes));
    assert.equal(summary.state, "attention", JSON.stringify(attributes));
    assert.equal(summary.attention, "sensor", JSON.stringify(attributes));
  }
});

test("an unavailable binary sensor with a class that is not watched changes nothing", () => {
  const summary = roomWith(
    lamp(),
    entity("binary_sensor.m", "unavailable", { device_class: "motion" }),
  );
  assert.equal(summary.state, "off");
});

// Decision 0028: somebody put it away, so only the Security page speaks about it.
test("a hidden binary sensor that is unavailable and has no class changes nothing", () => {
  const summary = roomWith(lamp(), entity("binary_sensor.s", "unavailable", {}, { hidden: true }));
  assert.deepEqual([summary.state, summary.attention], ["off", null]);
});

test("a binary sensor that is unknown, or live, without a class changes nothing", () => {
  for (const value of ["unknown", "on", "off"]) {
    const summary = roomWith(lamp(), entity("binary_sensor.s", value));
    assert.equal(summary.state, "off", value);
    assert.equal(summary.attention, null, value);
  }
});

test("a sensor that is not a binary sensor and has no class changes nothing", () => {
  assert.equal(roomWith(lamp(), entity("sensor.t", "unavailable")).state, "off");
  assert.equal(roomWith(lamp(), entity("switch.s", "unavailable")).state, "off");
});

// Contract 1.4 to 1.7, section 3 "Room tile": a garage door or gate that is open or silent counts
// like a door, as a binary sensor and as a cover, so that a room does not look fine with its garage open.
for (const [label, id, attributes] of [
  ["a garage door sensor", "binary_sensor.g", { device_class: "garage_door" }],
  ["a garage door cover", "cover.g", { device_class: "garage" }],
  ["a gate cover", "cover.gate", { device_class: "gate" }],
] as const) {
  test(`${label} that is open asks for attention like an open door`, () => {
    const open = entity(id, id.startsWith("cover") ? "open" : "on", attributes);
    const summary = roomWith(open);
    assert.equal(summary.state, "attention");
    assert.equal(summary.attention, "open");
  });

  test(`${label} that is closed leaves the room alone`, () => {
    const closed = entity(id, id.startsWith("cover") ? "closed" : "off", attributes);
    assert.equal(roomWith(closed).state, "off");
  });

  test(`${label} that is silent is never fine`, () => {
    for (const state of ["unavailable", "unknown", "something else"]) {
      // The rest of the room reports, so the room is not simply unavailable.
      const summary = roomWith(entity(id, state, attributes), entity("light.g", "off"));
      assert.equal(summary.state, "attention", state);
      assert.equal(summary.attention, "sensor", state);
    }
  });
}

test("a gate cover that is opening is not closed", () => {
  const summary = roomWith(entity("cover.gate", "opening", { device_class: "gate" }));
  assert.equal(summary.attention, "open");
});

test("on old data a room with something to watch is not Off or on, and a warning stays", () => {
  const home = (door: string, options: Partial<HomeSnapshot> = {}) => ({
    ...modelHome({
      areas: [area("hall")],
      entities: [
        entity("binary_sensor.door", door, { device_class: "door" }, { areaId: "hall" }),
        entity("light.lamp", "off", {}, { areaId: "hall" }),
      ],
    }),
    ...options,
  });
  const state = (h: ReturnType<typeof home>) => {
    const { state, notKnown } = summariseRoom(h, "hall");
    return [state, notKnown];
  };
  assert.deepEqual(state(home("off")), ["off", false]);
  for (const old of [
    { freshness: "stale" },
    { freshness: "stale", connection: "offline" },
    { connection: "reconnecting" },
  ] as const) {
    assert.deepEqual(state(home("off", old)), ["unavailable", true]);
    assert.deepEqual(state(home("on", old)), ["attention", false]);
  }
});

// Hardening 1.10: a group of a lamp bridge is the same lamps again, so it is not an extra lamp.
const inRoom = { areaId: "r" };
const bridgeRoom = (group: Entity) =>
  summariseRoom(
    modelHome({
      areas: [area("r")],
      entities: [
        entity("light.a", "on", {}, inRoom),
        entity("light.b", "off", {}, inRoom),
        entity("light.c", "off", {}, inRoom),
        group,
      ],
    }),
    "r",
  );

test("a bridge group, without a list of members, is not an extra lamp and is not called twice", () => {
  for (const attributes of [{ is_hue_group: true }, { is_deconz_group: true, all_on: false }]) {
    const summary = bridgeRoom(entity("light.group", "on", attributes, inRoom));
    assert.equal(summary.lightsOn, 1, JSON.stringify(attributes));
    assert.deepEqual(summary.lightIds, ["light.a", "light.b", "light.c"]);
    assert.deepEqual(switchableLights(summary), ["light.a", "light.b", "light.c"]);
  }
});

test("a light that says it is not a bridge group stays a lamp", () => {
  for (const attributes of [
    { is_deconz_group: false },
    { is_hue_group: "true" },
    { is_hue_group: 1 },
    {},
  ]) {
    const summary = bridgeRoom(entity("light.group", "on", attributes, inRoom));
    assert.equal(summary.lightsOn, 2, JSON.stringify(attributes));
    assert.equal(summary.lightIds.length, 4);
  }
});

test("a bridge group with a list of members is not an extra lamp either", () => {
  const group = entity(
    "light.group",
    "on",
    { is_hue_group: true, entity_id: ["light.a", "light.b"] },
    inRoom,
  );
  const summary = bridgeRoom(group);
  assert.equal(summary.lightsOn, 1);
  assert.equal(summary.lightIds.length, 3);
});

test("a room whose only lights are bridge groups still counts and switches them", () => {
  const summary = summariseRoom(
    modelHome({
      areas: [area("r")],
      entities: [entity("light.group", "on", { is_hue_group: true }, inRoom)],
    }),
    "r",
  );
  assert.equal(summary.lightsOn, 1);
  assert.deepEqual(summary.lightIds, ["light.group"]);
});

test("a light is never in the list of calls twice", () => {
  const summary = bridgeRoom(entity("light.a", "on", {}, inRoom));
  assert.equal(new Set(summary.lightIds).size, summary.lightIds.length);
});

// Decision 0025: the ring says "in use", the dot is only for a sensor, and old data says neither.
const used = (
  things: readonly (readonly [string, string, string?])[],
  over: Partial<HomeSnapshot> = {},
) => {
  const home = modelHome({
    areas: [area("a")],
    entities: things.map(([id, state, device_class]) =>
      entity(id, state, device_class === undefined ? {} : { device_class }, { areaId: "a" }),
    ),
  });
  const { inUse, motion, playing } = summariseRoom({ ...home, ...over }, "a");
  return [inUse, motion, playing];
};

test("a room is in use by a sensor, a lamp that is on or media that plays", () => {
  for (const kind of ["motion", "occupancy", "presence"])
    assert.deepEqual(used([["binary_sensor.a", "on", kind]]), [true, true, false], kind);
  assert.deepEqual(used([["light.a", "on"]]), [true, false, false]);
  assert.deepEqual(used([["media_player.a", "playing"]]), [true, false, true]);
  assert.deepEqual(used([["media_player.a", "buffering"]]), [true, false, true]);
});

test("nothing else makes a room look used", () => {
  for (const thing of [
    ["binary_sensor.a", "off", "motion"],
    ["binary_sensor.a", "unavailable", "motion"],
    ["binary_sensor.a", "on", "door"],
    ["binary_sensor.a", "on", "vibration"],
    ["light.a", "off"],
    ["light.a", "unavailable"],
    ["media_player.a", "paused"],
    ["media_player.a", "idle"],
    ["media_player.a", "unavailable"],
    ["switch.a", "on"],
  ] as const)
    assert.deepEqual(used([thing]), [false, false, false], thing.join(" "));
});

test("old data never makes a room look used", () => {
  const all = [
    ["binary_sensor.a", "on", "motion"],
    ["light.a", "on"],
    ["media_player.a", "playing"],
  ] as const;
  assert.deepEqual(used(all), [true, true, true]);
  for (const over of [
    { freshness: "stale" },
    { connection: "offline" },
    { connection: "reconnecting", freshness: "stale" },
  ] as Partial<HomeSnapshot>[])
    assert.deepEqual(used(all, over), [false, false, false], JSON.stringify(over));
});
