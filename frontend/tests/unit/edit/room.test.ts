// What the pencil of a room stores (docs/contracts/2.5a-room.md, section 3).
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildHome } from "../../../src/data/model.ts";
import { groupsOf } from "../../../src/data/order.ts";
import { mergeSettings } from "../../../src/data/settings.ts";
import type { Layer } from "../../../src/edit/layers.ts";
import { withSettings } from "../../../src/edit/layers.ts";
import {
  automatic,
  canLightUp,
  extraIds,
  inUseIds,
  nameIn,
  withExtra,
  withHiddenItems,
  withInUse,
  withItemHidden,
  withItemsOrder,
  withName,
} from "../../../src/edit/room.ts";
import { area, entity, snapshotOf } from "../data/support/snapshots.ts";

const home = snapshotOf({
  areas: [area("a"), area("b")],
  entities: [
    entity("light.one", "off", {}, { areaId: "a" }),
    entity("light.two", "off", {}, { areaId: "a" }),
    entity("light.three", "off", {}, { areaId: "a" }),
    entity("switch.plug", "off", {}, { areaId: "a" }),
    entity("light.other", "off", {}, { areaId: "b" }),
    entity("binary_sensor.motion", "off", { device_class: "motion" }, { areaId: "a" }),
    entity("sensor.power", "5", {}, { areaId: "a" }),
  ],
});
const shown = (layer: Layer, below: Layer = {}) =>
  groupsOf(buildHome(withSettings(home, mergeSettings(below, layer))), "a").map(({ items }) =>
    items.map(({ id }) => id),
  );

test("a name: trimmed, at most 80 characters, and gone when it is empty or what is there anyway", () => {
  const layer = withName({}, "rooms", "a", "  The \n den ", "Living");
  assert.deepEqual(layer, { rooms: { a: { name: "The den" } } });
  assert.equal(nameIn(layer, "rooms", "a"), "The den");
  assert.deepEqual(withName(layer, "rooms", "a", " ", "Living"), {});
  assert.deepEqual(withName(layer, "rooms", "a", "Living", "Living"), {});
  const long = nameIn(
    withName({}, "items", "light.one", "\u{1f600}".repeat(200), "x"),
    "items",
    "light.one",
  );
  assert.equal(Array.from(long).length, 80);
});

test("an id with the name of a prototype is plain data", () => {
  for (const id of ["__proto__", "constructor"]) {
    const layer = withName({}, "items", id, "Mine", "x");
    assert.equal(nameIn(layer, "items", id), "Mine");
    assert.equal(nameIn({}, "items", id), "");
    assert.equal(mergeSettings(layer).itemNames.get(id), "Mine");
  }
  assert.equal(({} as { name?: string }).name, undefined);
});

test("hiding is stored only when it differs from the layer below", () => {
  const hidden = withItemHidden({}, {}, "light.one", true);
  assert.deepEqual(hidden, { items: { "light.one": { hidden: true } } });
  assert.deepEqual(withItemHidden(hidden, {}, "light.one", false), {});
  // Hidden for everybody, and shown again for one person.
  const back = withItemHidden({}, hidden, "light.one", false);
  assert.deepEqual(back, { items: { "light.one": { hidden: false } } });
  assert.ok(shown(back, hidden).flat().includes("light.one"));
  assert.ok(!shown(hidden).flat().includes("light.one"));
  // The pencil still has it.
  const model = withHiddenItems(withSettings(home, mergeSettings(hidden)));
  assert.ok(model.rooms.get("a")?.items.some(({ id }) => id === "light.one"));
});

test("an order: one group at a time, and back to how it was leaves nothing behind", () => {
  const order = ["light.three", "light.one", "light.two"];
  const layer = withItemsOrder({}, {}, home, "a", order);
  assert.deepEqual(layer, { rooms: { a: { items_order: order } } });
  assert.deepEqual(shown(layer)[0], order);
  const again = shown({})[0] as string[];
  assert.deepEqual(withItemsOrder(layer, {}, home, "a", again), {});
  // Another group stays as it was put.
  const both = withItemsOrder(
    { rooms: { a: { items_order: ["switch.plug"] } } },
    {},
    home,
    "a",
    order,
  );
  assert.deepEqual(both, { rooms: { a: { items_order: ["switch.plug", ...order] } } });
});

test("from another room: the page shows it too, and it stays where it is", () => {
  const layer = withExtra({}, {}, "a", "light.other", true);
  assert.deepEqual(extraIds(layer, {}, "a"), ["light.other"]);
  assert.ok(shown(layer)[0]?.includes("light.other"));
  const model = buildHome(withSettings(home, mergeSettings(layer)));
  assert.equal(model.items.get("light.other")?.roomId, "b");
  assert.ok(!model.rooms.get("a")?.items.some(({ id }) => id === "light.other"));
  assert.ok(groupsOf(model, "b")[0]?.items.some(({ id }) => id === "light.other"));
  // Hidden wins, and taking it off for one person while the house has it is an empty list.
  const hidden = withItemHidden(layer, {}, "light.other", true);
  assert.ok(!shown(hidden).flat().includes("light.other"));
  assert.deepEqual(withExtra({}, layer, "a", "light.other", false), {
    rooms: { a: { extra_items: [] } },
  });
  assert.deepEqual(withExtra(layer, {}, "a", "light.other", false), {});
});

test("what lights a room up: automatic, a list, or nothing", () => {
  assert.equal(inUseIds({}, {}, "a"), undefined);
  const none = withInUse({}, {}, "a", []);
  assert.deepEqual(none, { rooms: { a: { in_use_by: [] } } });
  assert.deepEqual(withInUse(none, {}, "a", null), {});
  const list = withInUse({}, {}, "a", ["switch.plug"]);
  assert.deepEqual(inUseIds({}, list, "a"), ["switch.plug"]);
  // The same as for everybody is not stored.
  assert.deepEqual(withInUse({}, list, "a", ["switch.plug"]), {});
  const items = buildHome(home).rooms.get("a")?.items ?? [];
  assert.deepEqual(automatic(items), [
    "light.one",
    "light.two",
    "light.three",
    "binary_sensor.motion",
  ]);
  assert.deepEqual(
    items.filter((item) => !canLightUp(item)).map(({ id }) => id),
    ["sensor.power"],
  );
});
