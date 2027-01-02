// The rooms while somebody changes the home (docs/contracts/2.4-pencil.md). Invented ids.
import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeSettings } from "../../../src/data/settings.ts";
import { withSettings } from "../../../src/edit/layers.ts";
import { moved, orderBelow, withFloorOrder, withHiddenRooms } from "../../../src/edit/rooms.ts";
import { area, snapshotOf } from "../data/support/snapshots.ts";

const home = snapshotOf({
  floors: [
    { id: "low", name: "Low", level: 0 },
    { id: "high", name: "High", level: 1 },
  ],
  areas: [
    area("a", { floorId: "low" }),
    area("b", { floorId: "low" }),
    area("c", { floorId: "low" }),
    area("d", { floorId: "high" }),
    area("e", { floorId: "high" }),
  ],
});
const roomsOf = (settings: object) =>
  withHiddenRooms(withSettings(home, mergeSettings(settings))).floors.map((floor) => floor.roomIds);

test("a hidden room keeps its place for the person who changes the home", () => {
  const settings = { rooms_order: ["c", "b", "a"], rooms: { b: { hidden: true } } };
  assert.deepEqual(roomsOf(settings)[0], ["c", "b", "a"]);
  assert.deepEqual(roomsOf({ rooms: { a: { hidden: true } } })[0], ["a", "b", "c"]);
});

test("one thing goes to another place, and the list that was there does not change", () => {
  const list = ["a", "b", "c", "d"];
  assert.deepEqual(moved(list, 0, 2), ["b", "c", "a", "d"]);
  assert.deepEqual(moved(list, 3, 0), ["d", "a", "b", "c"]);
  assert.deepEqual(list, ["a", "b", "c", "d"]);
});

test("only the floor that a person changed is stored", () => {
  const below = ["a", "b", "c"];
  const once = withFloorOrder({}, ["b", "a", "c"], below);
  assert.deepEqual(once, { rooms_order: ["b", "a", "c"] });
  const both = withFloorOrder(once, ["e", "d"], ["d", "e"]);
  assert.deepEqual(both, { rooms_order: ["b", "a", "c", "e", "d"] });
  assert.deepEqual(roomsOf(both), [
    ["b", "a", "c"],
    ["e", "d"],
  ]);
  // Put back: nothing of this floor is stored any more, and the other floor stays.
  assert.deepEqual(withFloorOrder(both, below, below), { rooms_order: ["e", "d"] });
});

test("the order without a person's own layer is the one of the house, else of Home Assistant", () => {
  assert.deepEqual(orderBelow(home, {}, "low"), ["a", "b", "c"]);
  assert.deepEqual(orderBelow(home, { rooms_order: ["c"] }, "low"), ["c", "a", "b"]);
  assert.deepEqual(orderBelow(home, {}, "gone"), []);
});

test("a list with something else in it is not trusted", () => {
  const layer = { rooms_order: ["x", 5, null, "a"] } as never;
  assert.deepEqual(withFloorOrder(layer, ["b", "a"], ["a", "b"]), { rooms_order: ["x", "b", "a"] });
});
