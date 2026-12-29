import assert from "node:assert/strict";
import { test } from "node:test";
import { buildHome } from "../../../src/data/model.ts";
import {
  area,
  device,
  entity,
  floor,
  snapshotOf,
} from "./support/snapshots.ts";

const ids = (items: readonly { readonly id: string }[]) =>
  items.map((item) => item.id);

test("floors come by level, a floor without a level last, then the rooms without a floor", () => {
  const model = buildHome(
    snapshotOf({
      floors: [
        floor("none", null),
        floor("top", 2),
        floor("ground", 0),
        floor("cellar", -1),
        floor("none2"),
      ],
      areas: [
        area("a-top", { floorId: "top" }),
        area("a-loose"),
        area("a-ground", { floorId: "ground" }),
        area("a-none", { floorId: "none" }),
        area("a-ground-2", { floorId: "ground" }),
      ],
    }),
  );
  assert.deepEqual(
    model.floors.map((group) => [group.id, group.roomIds]),
    [
      ["cellar", []],
      ["ground", ["a-ground", "a-ground-2"]],
      ["top", ["a-top"]],
      ["none", ["a-none"]],
      ["none2", []],
      [null, ["a-loose"]],
    ],
  );
});

test("floors with the same level keep the order of the registry", () => {
  const many = Array.from({ length: 30 }, (_, i) => floor(`f${i}`, 1));
  const model = buildHome(snapshotOf({ floors: many }));
  assert.deepEqual(
    model.floors.map((group) => group.id),
    many.map((f) => f.id),
  );
});

test("no group without a floor when every room has one", () => {
  const model = buildHome(
    snapshotOf({
      floors: [floor("f", 0)],
      areas: [area("r", { floorId: "f" })],
    }),
  );
  assert.deepEqual(
    model.floors.map((group) => group.id),
    ["f"],
  );
});

test("an area with a floor that does not exist is a room without a floor", () => {
  const model = buildHome(
    snapshotOf({ areas: [area("r", { floorId: "gone" })] }),
  );
  assert.equal(model.rooms.get("r")?.floorId, null);
  assert.deepEqual(
    model.floors.map((group) => [group.id, group.roomIds]),
    [[null, ["r"]]],
  );
});

test("the entity's own area wins over the area of its device", () => {
  const model = buildHome(
    snapshotOf({
      areas: [area("kitchen"), area("hall")],
      devices: [device("d1", "hall")],
      entities: [
        entity("light.own", "on", {}, { deviceId: "d1", areaId: "kitchen" }),
        entity("light.follows", "on", {}, { deviceId: "d1" }),
      ],
    }),
  );
  assert.equal(model.items.get("light.own")?.roomId, "kitchen");
  assert.equal(model.items.get("light.follows")?.roomId, "hall");
  assert.deepEqual(ids(model.rooms.get("kitchen")?.items ?? []), ["light.own"]);
  assert.deepEqual(ids(model.rooms.get("hall")?.items ?? []), [
    "light.follows",
  ]);
});

test("an area that does not exist counts as no area, for the entity and for its device", () => {
  const model = buildHome(
    snapshotOf({
      areas: [area("hall")],
      devices: [device("d1", "gone")],
      entities: [
        entity("light.own", "on", {}, { areaId: "gone" }),
        // The own area is gone, so the entity has none: the device is not asked.
        entity("light.both", "on", {}, { areaId: "gone", deviceId: "d2" }),
        entity("light.device", "on", {}, { deviceId: "d1" }),
        entity("light.nodevice", "on", {}, { deviceId: "missing-device" }),
      ],
      ...{},
    }),
  );
  for (const id of [
    "light.own",
    "light.both",
    "light.device",
    "light.nodevice",
  ]) {
    assert.equal(model.items.get(id)?.roomId, null, id);
  }
  assert.deepEqual(ids(model.unassigned), [
    "light.own",
    "light.both",
    "light.device",
    "light.nodevice",
  ]);
  assert.deepEqual(model.rooms.get("hall")?.items, []);
});

test("a house without areas gives no rooms and everything is unassigned", () => {
  const model = buildHome(
    snapshotOf({
      floors: [floor("f", 0)],
      entities: [
        entity("light.a"),
        entity("switch.b"),
        entity("lock.c", "locked"),
      ],
    }),
  );
  assert.equal(model.rooms.size, 0);
  assert.deepEqual(ids(model.unassigned), ["light.a", "switch.b", "lock.c"]);
  assert.deepEqual(ids(model.safety), ["lock.c"]);
  assert.deepEqual(
    model.floors.map((group) => [group.id, group.roomIds]),
    [["f", []]],
  );
});

test("hidden, config and diagnostic entities are in items but not in a room or unassigned", () => {
  const model = buildHome(
    snapshotOf({
      areas: [area("r")],
      entities: [
        entity("light.shown", "on", {}, { areaId: "r" }),
        entity("light.hidden", "on", {}, { areaId: "r", hidden: true }),
        entity("sensor.config", "1", {}, { areaId: "r", category: "config" }),
        entity("sensor.diag", "1", {}, { areaId: "r", category: "diagnostic" }),
        entity("light.loose_hidden", "on", {}, { hidden: true }),
        entity("sensor.loose_diag", "1", {}, { category: "diagnostic" }),
        entity("light.loose"),
      ],
    }),
  );
  assert.equal(model.items.size, 7);
  assert.deepEqual(ids(model.rooms.get("r")?.items ?? []), ["light.shown"]);
  assert.deepEqual(ids(model.unassigned), ["light.loose"]);
});

test("safety items stay in the safety lists when they are hidden, in a diagnostic or in no room", () => {
  const model = buildHome(
    snapshotOf({
      areas: [area("r")],
      entities: [
        entity(
          "binary_sensor.smoke",
          "off",
          { device_class: "smoke" },
          { areaId: "r", hidden: true },
        ),
        entity(
          "binary_sensor.co",
          "off",
          { device_class: "carbon_monoxide" },
          { areaId: "r", category: "diagnostic" },
        ),
        entity("lock.front", "locked", {}, { areaId: "r" }),
        entity(
          "cover.garage",
          "closed",
          { device_class: "garage" },
          { hidden: true },
        ),
        entity("light.lamp", "on", {}, { areaId: "r" }),
      ],
    }),
  );
  assert.deepEqual(ids(model.safety), [
    "binary_sensor.smoke",
    "binary_sensor.co",
    "lock.front",
    "cover.garage",
  ]);
  const room = model.rooms.get("r");
  assert.deepEqual(ids(room?.safety ?? []), [
    "binary_sensor.smoke",
    "binary_sensor.co",
    "lock.front",
  ]);
  assert.deepEqual(ids(room?.items ?? []), ["lock.front", "light.lamp"]);
  assert.deepEqual(
    ids(model.unassigned),
    [],
    "the hidden garage door is not shown",
  );
});

test("every safety kind is in the safety list", () => {
  const entities = [
    entity("lock.a", "locked"),
    entity("alarm_control_panel.a", "disarmed"),
    entity("cover.garage", "closed", { device_class: "garage" }),
    entity("cover.gate", "closed", { device_class: "gate" }),
    entity("cover.door", "closed", { device_class: "door" }),
    entity("cover.window", "closed", { device_class: "window" }),
    entity("binary_sensor.door", "off", { device_class: "door" }),
    entity("binary_sensor.window", "off", { device_class: "window" }),
    entity("binary_sensor.smoke", "off", { device_class: "smoke" }),
    entity("binary_sensor.co", "off", { device_class: "carbon_monoxide" }),
    entity("binary_sensor.gas", "off", { device_class: "gas" }),
    entity("binary_sensor.heat", "off", { device_class: "heat" }),
    entity("binary_sensor.leak", "off", { device_class: "moisture" }),
    // Not safety kinds.
    entity("light.a"),
    entity("cover.blind", "open", { device_class: "blind" }),
    entity("binary_sensor.motion", "off", { device_class: "motion" }),
    entity("binary_sensor.lockish", "on", { device_class: "lock" }),
    entity("sensor.moist", "40", {
      device_class: "moisture",
      unit_of_measurement: "%",
    }),
  ];
  const model = buildHome(snapshotOf({ entities }));
  assert.equal(model.safety.length, 13);
  assert.ok(model.safety.every((item) => item.entity.id !== "light.a"));
});

test("a room names the temperature and humidity sensors of its area, only when they are one", () => {
  const model = buildHome(
    snapshotOf({
      areas: [
        area("a", {
          temperatureEntityId: "sensor.t",
          humidityEntityId: "sensor.h",
        }),
        area("b", {
          temperatureEntityId: "sensor.fake_t",
          humidityEntityId: "sensor.gone",
        }),
        area("c", {
          temperatureEntityId: "sensor.h",
          humidityEntityId: "sensor.t",
        }),
        area("d", { temperatureEntityId: null, humidityEntityId: null }),
      ],
      entities: [
        entity("sensor.t", "21", {
          device_class: "temperature",
          unit_of_measurement: "\u00b0C",
        }),
        entity("sensor.h", "50", {
          device_class: "humidity",
          unit_of_measurement: "%",
        }),
        // A text for a unit is no unit.
        entity("sensor.fake_t", "21", {
          device_class: "temperature",
          unit_of_measurement: "<b>C</b>",
        }),
      ],
    }),
  );
  assert.equal(model.rooms.get("a")?.temperature?.id, "sensor.t");
  assert.equal(model.rooms.get("a")?.humidity?.id, "sensor.h");
  assert.equal(model.rooms.get("b")?.temperature, null);
  assert.equal(model.rooms.get("b")?.humidity, null);
  // The area names a humidity sensor as its temperature: not a temperature.
  assert.equal(model.rooms.get("c")?.temperature, null);
  assert.equal(model.rooms.get("c")?.humidity, null);
  assert.equal(model.rooms.get("d")?.temperature, null);
});

test("names of floors, rooms and items are cleaned, and the id stands in when nothing is left", () => {
  const model = buildHome(
    snapshotOf({
      floors: [floor("f", 0, "Ground\u202E floor"), floor("g", 1, "\u200b")],
      areas: [
        area("r", { name: "Hall\u200b   way", floorId: "f" }),
        area("s", { name: "\u202e" }),
      ],
      entities: [
        entity(
          "light.a",
          "on",
          {},
          { name: `All doors locked\u202E${"x".repeat(200)}` },
        ),
        entity("light.b", "on", {}, { name: "\u200b\u200d" }),
      ],
    }),
  );
  assert.equal(model.floors[0]?.name, "Ground floor");
  assert.equal(model.floors[1]?.name, "g");
  assert.equal(
    model.floors[model.floors.length - 1]?.name,
    "",
    "the group without a floor has no name",
  );
  assert.equal(model.rooms.get("r")?.name, "Hall way");
  assert.equal(model.rooms.get("s")?.name, "s");
  const name = model.items.get("light.a")?.name as string;
  assert.ok(name.startsWith("All doors locked"));
  assert.ok(Array.from(name).length <= 80);
  assert.equal(model.items.get("light.b")?.name, "light.b");
});

test("an item says whether it is deliberate, whether it reports, and what its members are", () => {
  const model = buildHome(
    snapshotOf({
      entities: [
        entity("lock.a", "locked"),
        entity("light.a", "unavailable"),
        entity("light.b", "on", {}, { noState: true }),
        entity("light.c", "unknown"),
        entity("cover.blind", "open", { device_class: "blind" }),
        entity("cover.nothing", "open"),
        entity("group.locks", "on", { entity_id: ["lock.a", "light.a"] }),
        entity("light.lamps", "on", {
          entity_id: ["light.a", "light.c", "light.lamps"],
        }),
      ],
    }),
  );
  const item = (id: string) => model.items.get(id);
  assert.equal(item("lock.a")?.deliberate, true);
  assert.equal(item("light.a")?.deliberate, false);
  assert.equal(item("cover.blind")?.deliberate, false);
  assert.equal(item("cover.nothing")?.deliberate, true);
  assert.equal(item("cover.nothing")?.kind, "other");
  assert.equal(
    item("group.locks")?.deliberate,
    true,
    "a group that holds a lock",
  );
  assert.equal(item("light.lamps")?.deliberate, false);
  assert.equal(item("lock.a")?.report, "live");
  assert.equal(item("light.a")?.report, "silent");
  assert.equal(item("light.c")?.report, "silent");
  assert.equal(item("light.b")?.report, "missing");
  assert.deepEqual(item("group.locks")?.members, ["lock.a", "light.a"]);
  assert.deepEqual(
    item("light.lamps")?.members,
    ["light.a", "light.c"],
    "never itself",
  );
  assert.deepEqual(item("lock.a")?.members, []);
});

test("a light that is in a light group of the same room stays an item of its own", () => {
  const model = buildHome(
    snapshotOf({
      areas: [area("r")],
      entities: [
        entity("light.a", "on", {}, { areaId: "r" }),
        entity("light.b", "on", {}, { areaId: "r" }),
        entity(
          "light.all",
          "on",
          { entity_id: ["light.a", "light.b"] },
          { areaId: "r" },
        ),
      ],
    }),
  );
  const room = model.rooms.get("r");
  assert.deepEqual(ids(room?.items ?? []), ["light.a", "light.b", "light.all"]);
  assert.deepEqual(
    room?.items.map((item) => item.kind),
    ["light", "light", "light_group"],
  );
});

test("items hold every entity, in the order of the snapshot", () => {
  const entities = [
    entity("switch.z"),
    entity("light.a"),
    entity("lock.m", "locked"),
  ];
  const model = buildHome(snapshotOf({ entities }));
  assert.deepEqual(Array.from(model.items.keys()), [
    "switch.z",
    "light.a",
    "lock.m",
  ]);
  assert.equal(model.snapshot, model.snapshot);
});

test("a snapshot with nothing in it gives an empty model", () => {
  const model = buildHome(snapshotOf({ freshness: "loading" }));
  assert.equal(model.items.size, 0);
  assert.equal(model.rooms.size, 0);
  assert.deepEqual(model.floors, []);
  assert.deepEqual(model.unassigned, []);
  assert.deepEqual(model.safety, []);
});

test("hostile ids in the maps are plain data", () => {
  const entities = [entity("light.__proto__"), entity("light.constructor")];
  const model = buildHome(
    snapshotOf({
      areas: [area("__proto__"), area("constructor")],
      entities: [
        entity("light.a", "on", {}, { areaId: "__proto__" }),
        entity("light.b", "on", {}, { areaId: "constructor" }),
        ...entities,
      ],
    }),
  );
  assert.deepEqual(ids(model.rooms.get("__proto__")?.items ?? []), ["light.a"]);
  assert.deepEqual(ids(model.rooms.get("constructor")?.items ?? []), [
    "light.b",
  ]);
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
});

// Hardening 1.10, F-loose: "No room" lists what a person looks for in a room, not the services of
// the house. Decided by domain only, never by name, and in a room everything stays.
test("the page No room leaves out the domains that are not things of a room, by domain only", () => {
  const out = [
    "sun.sun",
    "person.someone",
    "zone.place",
    "weather.forecast",
    "tts.speech",
    "stt.listener",
    "conversation.agent",
    "assist_satellite.hall",
    "wake_word.word",
    "ai_task.writer",
    "event.press",
    "scene.evening",
    "script.routine",
    "automation.rule",
    "todo.list",
    "calendar.days",
    "update.firmware",
    "notify.phone",
    "image.picture",
    "tag.card",
    "device_tracker.phone",
    "geo_location.quake",
    "image_processing.faces",
  ];
  const stay = [
    "light.a",
    "switch.b",
    "sensor.c",
    "lock.d",
    "button.e",
    "input_boolean.f",
    "input_number.g",
    "binary_sensor.h",
    "media_player.i",
    "climate.j",
    "cover.k",
    "timer.l",
    "counter.m",
    "number.n",
    "select.o",
  ];
  const model = buildHome(
    snapshotOf({
      areas: [area("r")],
      entities: [
        ...out.map((id) => entity(id, "on")),
        ...stay.map((id) => entity(id, "on")),
        ...out.map((id) => entity(`${id}_in`, "on", {}, { areaId: "r" })),
        // The name says nothing: a light that is called "sun" stays.
        entity("light.sun", "on", {}, { name: "Sun" }),
      ],
    }),
  );
  assert.deepEqual(ids(model.unassigned), [...stay, "light.sun"]);
  assert.equal(
    model.rooms.get("r")?.items.length,
    out.length,
    "in a room they stay",
  );
  assert.equal(
    model.items.size,
    out.length * 2 + stay.length + 1,
    "and are still in the model",
  );
});

test("what the security page accepts is never left out of No room", () => {
  const model = buildHome(
    snapshotOf({
      entities: [
        entity("lock.door", "locked"),
        entity("binary_sensor.thing", "on"),
        entity("cover.gate", "open"),
        entity("alarm_control_panel.house", "disarmed"),
      ],
    }),
  );
  assert.equal(model.unassigned.length, 4);
});
