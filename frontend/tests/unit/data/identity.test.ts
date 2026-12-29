import assert from "node:assert/strict";
import { test } from "node:test";
import { buildHome } from "../../../src/data/model.ts";
import type { Entity } from "../../../src/home/types.ts";
import { area, entity, floor, snapshotOf } from "./support/snapshots.ts";

function house(entities: readonly Entity[]) {
  return snapshotOf({
    floors: [floor("f", 0)],
    areas: [area("kitchen", { floorId: "f" }), area("hall", { floorId: "f" })],
    entities,
  });
}

const lamp = entity("light.lamp", "on", {}, { areaId: "kitchen" });
const plug = entity("switch.plug", "off", {}, { areaId: "kitchen" });
const door = entity("lock.door", "locked", {}, { areaId: "hall" });
const stove = entity("switch.stove", "off", {}, { areaId: "hall" });
const loose = entity("light.loose");

test("a rebuild with one changed state keeps every other item and room, by identity", () => {
  const first = buildHome(house([lamp, plug, door, stove, loose]));
  const toggled = entity("light.lamp", "off", {}, { areaId: "kitchen" });
  const second = buildHome(house([toggled, plug, door, stove, loose]), first);
  assert.notEqual(second.items.get("light.lamp"), first.items.get("light.lamp"));
  for (const id of ["switch.plug", "lock.door", "switch.stove", "light.loose"]) {
    assert.equal(second.items.get(id), first.items.get(id), id);
  }
  assert.notEqual(second.rooms.get("kitchen"), first.rooms.get("kitchen"));
  assert.equal(
    second.rooms.get("hall"),
    first.rooms.get("hall"),
    "the other room is the same object",
  );
  assert.equal(second.items.get("light.lamp")?.entity, toggled);
});

test("a rebuild of the same entities gives the same items and rooms", () => {
  const first = buildHome(house([lamp, plug, door, stove, loose]));
  const second = buildHome(house([lamp, plug, door, stove, loose]), first);
  for (const [id, item] of first.items) assert.equal(second.items.get(id), item, id);
  for (const [id, room] of first.rooms) assert.equal(second.rooms.get(id), room, id);
  assert.notEqual(second, first);
});

test("an item changes when its room changes, and the rooms on both sides change", () => {
  const first = buildHome(house([lamp, door]));
  const moved = entity("light.lamp", "on", {}, { areaId: "hall" });
  assert.notEqual(moved, lamp);
  const second = buildHome(house([moved, door]), first);
  assert.equal(second.items.get("light.lamp")?.roomId, "hall");
  assert.notEqual(second.rooms.get("kitchen"), first.rooms.get("kitchen"));
  assert.notEqual(second.rooms.get("hall"), first.rooms.get("hall"));
});

test("a room changes when its name or its floor changes, and not otherwise", () => {
  const first = buildHome(house([lamp]));
  const renamed = snapshotOf({
    floors: [floor("f", 0)],
    areas: [area("kitchen", { floorId: "f", name: "Cooking" }), area("hall", { floorId: "f" })],
    entities: [lamp],
  });
  const second = buildHome(renamed, first);
  assert.notEqual(second.rooms.get("kitchen"), first.rooms.get("kitchen"));
  assert.equal(second.rooms.get("hall"), first.rooms.get("hall"));
  assert.equal(second.items.get("light.lamp"), first.items.get("light.lamp"));
});

test("a group item follows its members: it changes when a member makes it deliberate", () => {
  const group = entity("group.all", "on", { entity_id: ["light.a", "light.b"] });
  const a = entity("light.a");
  const harmless = buildHome(snapshotOf({ entities: [group, a, entity("light.b")] }));
  assert.equal(harmless.items.get("group.all")?.deliberate, false);
  const withLock = buildHome(snapshotOf({ entities: [group, a, entity("light.b")] }), harmless);
  assert.equal(
    withLock.items.get("group.all"),
    harmless.items.get("group.all"),
    "same data, same item",
  );
  // The member b is now a lock: the same group entity is deliberate.
  const lockInstead = buildHome(
    snapshotOf({ entities: [group, a, entity("light.b", "on", { entity_id: ["lock.front"] })] }),
    harmless,
  );
  assert.equal(lockInstead.items.get("group.all")?.deliberate, true);
  assert.notEqual(lockInstead.items.get("group.all"), harmless.items.get("group.all"));
});

test("an earlier model of another house does no harm", () => {
  const other = buildHome(snapshotOf({ entities: [entity("light.lamp", "off")] }));
  const model = buildHome(house([lamp, plug]), other);
  assert.equal(model.items.get("light.lamp")?.entity, lamp);
  assert.equal(model.rooms.get("kitchen")?.items.length, 2);
});
