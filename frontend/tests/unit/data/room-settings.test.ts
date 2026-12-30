// What the settings of a room do to the pages (docs/contracts/2.5a-room.md, section 2).
import assert from "node:assert/strict";
import { test } from "node:test";
import { summariseRoom } from "../../../src/cards/room-state.ts";
import { buildHome } from "../../../src/data/model.ts";
import { groupsOf, inOwnOrder } from "../../../src/data/order.ts";
import { mergeSettings } from "../../../src/data/settings.ts";
import type { Entity, HomeSnapshot } from "../../../src/home/types.ts";
import { area, entity, snapshotOf } from "./support/snapshots.ts";

const homeWith = (entities: Entity[], ...layers: unknown[]): HomeSnapshot => ({
  ...snapshotOf({ areas: [area("a", { name: "Living" }), area("b")], entities }),
  settings: mergeSettings(...layers),
});
const lamp = (id: string, value = "off", areaId = "a") =>
  entity(`light.${id}`, value, {}, { areaId });

test("own names are cleaned like every name, and nothing left means the name of Home Assistant", () => {
  const model = buildHome(
    homeWith([lamp("one"), lamp("two")], {
      rooms: { a: { name: "\u202eD\u200ben" } },
      items: { "light.one": { name: "<b>x</b>\n" }, "light.two": { name: "\u200b" } },
    }),
  );
  assert.equal(model.rooms.get("a")?.name, "Den");
  assert.equal(model.items.get("light.one")?.name, "<b>x</b>");
  assert.equal(model.items.get("light.two")?.name, model.items.get("light.two")?.entity.name);
});

test("hostile settings: what has the wrong type is ignored", () => {
  for (const wrong of [null, 5, "x", [], [5], { a: 5 }, { a: { name: 5, items_order: "x" } }]) {
    const model = buildHome(homeWith([lamp("one")], { rooms: wrong, items: wrong }));
    assert.equal(model.rooms.get("a")?.name, "Living");
    assert.equal(model.rooms.get("a")?.items.length, 1);
  }
});

test("the layers: an order adds, a name and a list replace", () => {
  const house = {
    rooms: { a: { name: "House", items_order: ["x"], extra_items: ["e"], in_use_by: ["i"] } },
  };
  const user = { rooms: { a: { items_order: ["y"], extra_items: [] } } };
  const room = mergeSettings(house, user).rooms.get("a");
  assert.deepEqual(room, { name: "House", order: ["y", "x"], extra: [], inUseBy: ["i"] });
});

test("the order: these first, what is gone or twice is ignored", () => {
  const items = Array.from(buildHome(homeWith([lamp("a"), lamp("b"), lamp("c")])).items.values());
  const ids = inOwnOrder(items, ["light.c", "light.gone", "light.c"]).map(({ id }) => id);
  assert.deepEqual(ids, ["light.c", "light.a", "light.b"]);
});

test("a hidden lamp does not count on the tile, and a hidden open door is still for Security", () => {
  const entities = [
    lamp("one", "on"),
    entity("binary_sensor.door", "on", { device_class: "door" }, { areaId: "a" }),
  ];
  const items = { "light.one": { hidden: true }, "binary_sensor.door": { hidden: true } };
  const home = homeWith(entities, { items });
  const model = buildHome(home);
  assert.equal(model.rooms.get("a")?.items.length, 0);
  assert.equal(summariseRoom(home, "a").lightsOn, 0);
  assert.deepEqual(
    model.safety.map(({ id }) => id),
    ["binary_sensor.door"],
  );
  // Open is worth a look: on the page of the room it stands on top, as a sensor that Home Assistant hides.
  assert.equal(groupsOf(model, "a")[0]?.name, "attention");
});

test("a smoke alarm shows and sounds, hidden or not", () => {
  const smoke = entity("binary_sensor.smoke", "on", { device_class: "smoke" }, { areaId: "a" });
  const home = homeWith([smoke], { items: { "binary_sensor.smoke": { hidden: true } } });
  assert.equal(summariseRoom(home, "a").state, "alarm");
  assert.equal(groupsOf(buildHome(home), "a")[0]?.name, "attention");
});

test("what lights a room up: by itself, by a list, also from elsewhere, or never", () => {
  const entities = [
    lamp("one", "on"),
    entity("switch.plug", "off", {}, { areaId: "a" }),
    entity("switch.far", "on", {}, { areaId: "b" }),
  ];
  const inUse = (by?: string[]) =>
    summariseRoom(homeWith(entities, by && { rooms: { a: { in_use_by: by } } }), "a").inUse;
  assert.equal(inUse(), true);
  assert.equal(inUse([]), false);
  assert.equal(inUse(["switch.plug"]), false);
  assert.equal(inUse(["switch.far"]), true);
  assert.equal(inUse(["switch.gone"]), false);
});

test("a room without a thermometer has nothing to say; one that is silent has a dash", () => {
  const warm = entity(
    "sensor.t",
    "unavailable",
    { device_class: "temperature", unit_of_measurement: "\u00b0C" },
    { areaId: "a" },
  );
  assert.equal(summariseRoom(homeWith([lamp("one")]), "a").thermometer, false);
  assert.equal(summariseRoom(homeWith([warm]), "a").thermometer, true);
});
