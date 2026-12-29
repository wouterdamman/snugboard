import assert from "node:assert/strict";
import { test } from "node:test";
import { buildHome } from "../../../src/data/model.ts";
import { type Group, groupsOf, SteadyGroups } from "../../../src/data/order.ts";
import { area, entity, snapshotOf } from "./support/snapshots.ts";

type Spec = readonly [
  id: string,
  state: string,
  attributes?: Record<string, unknown>,
  over?: object,
];

const model = (specs: readonly Spec[], areaId: string | null = "room") =>
  buildHome(
    snapshotOf({
      areas: [area("room")],
      entities: specs.map(([id, state, attributes, over]) =>
        entity(id, state, attributes ?? {}, { areaId, ...over }),
      ),
    }),
  );
const names = (groups: readonly Group[]) =>
  groups.map((group) => `${group.name}: ${group.items.map((item) => item.id).join(" ")}`);

const ROOM: readonly Spec[] = [
  ["sensor.power", "12", { device_class: "power", unit_of_measurement: "W" }],
  ["switch.plug", "on"],
  ["binary_sensor.door", "off", { device_class: "door" }],
  ["light.lamp", "on"],
  ["climate.heater", "heat"],
  ["binary_sensor.window", "on", { device_class: "window" }],
  ["cover.blind", "open", { device_class: "blind" }],
  ["media_player.tv", "off"],
  ["binary_sensor.smoke", "off", { device_class: "smoke" }, { hidden: true }],
];

test("what needs attention is first, then what people use, then measurements", () => {
  assert.deepEqual(names(groupsOf(model(ROOM), "room")), [
    "attention: binary_sensor.window",
    "lights: light.lamp",
    "climate: climate.heater",
    "covers: cover.blind",
    "media: media_player.tv",
    "entries: binary_sensor.door",
    "devices: switch.plug",
    "readings: sensor.power",
  ]);
});

test("a hidden detector is there when it warns or is silent, not when it is calm", () => {
  const smoke = (state: string): Spec => [
    "binary_sensor.smoke",
    state,
    { device_class: "smoke" },
    { hidden: true },
  ];
  assert.deepEqual(names(groupsOf(model([smoke("on")]), "room")), [
    "attention: binary_sensor.smoke",
  ]);
  assert.deepEqual(names(groupsOf(model([smoke("off")]), "room")), []);
});

test("without a room: the things of no room, and a room that does not exist has none", () => {
  const loose = model([["light.lamp", "on"]], null);
  assert.deepEqual(names(groupsOf(loose, null)), ["lights: light.lamp"]);
  assert.deepEqual(groupsOf(loose, "room"), []);
  for (const id of ["nope", "__proto__", "constructor"]) assert.deepEqual(groupsOf(loose, id), []);
});

test("nothing moves while a person looks, except for an alarm and a thing that is added", () => {
  const change = (id: string, state: string, more: readonly Spec[] = []) =>
    model([
      ...ROOM.map(
        (spec): Spec => (spec[0] === id ? [id, state, spec[2] ?? {}, spec[3] ?? {}] : spec),
      ),
      ...more,
    ]);
  const steady = new SteadyGroups();
  const before = names(steady.of(model(ROOM), "room"));
  assert.deepEqual(names(steady.of(change("binary_sensor.window", "off"), "room")), before);
  const opened = steady.of(change("binary_sensor.door", "on"), "room");
  assert.deepEqual(names(opened), before);
  // The place stays, the state is the new one.
  const door = opened.flatMap((group) => group.items).find((i) => i.id === "binary_sensor.door");
  assert.equal(door?.entity.state?.value, "on");
  const alarm = names(steady.of(change("binary_sensor.smoke", "on"), "room"));
  assert.equal(alarm[0], "attention: binary_sensor.smoke binary_sensor.window");
  assert.match(
    names(steady.of(change("", "", [["light.new", "off"]]), "room"))[1] ?? "",
    /light\.new/,
  );
});
