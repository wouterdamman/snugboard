// Which lights count as lamps (decision 0027): a group is not one more lamp when its lamps count
// already, and no lamp drops out of the count or out of the calls of a room.
import assert from "node:assert/strict";
import { test } from "node:test";
import { summariseRoom } from "../../../src/cards/room-state.ts";
import { modelOf } from "../../../src/data/cache.ts";
import { countedLights, MAX_GROUP_MEMBERS } from "../../../src/data/groups.ts";
import type { Entity } from "../../../src/home/types.ts";
import { area, type EntityOptions, entity, snapshotOf } from "./support/snapshots.ts";

const lamp = (name: string, options: EntityOptions = {}, state = "on") =>
  entity(`light.${name}`, state, {}, { areaId: "r", ...options });
const group = (name: string, members: readonly string[], options: EntityOptions = {}) =>
  entity(
    `light.${name}`,
    "on",
    { entity_id: members.map((id) => (id.includes(".") ? id : `light.${id}`)) },
    { areaId: "r", ...options },
  );
const home = (entities: readonly Entity[]) =>
  snapshotOf({ areas: [area("r"), area("other")], entities });
function counted(...entities: Entity[]): string[] {
  const model = modelOf(home(entities));
  return countedLights(model.rooms.get("r")?.items ?? [], model).map((item) => item.id.slice(6));
}

test("a group of lamps in the same room is not one more lamp, on the tile and in the calls", () => {
  const all = [lamp("a"), lamp("b"), group("both", ["a", "b"])];
  assert.deepEqual(counted(...all), ["a", "b"]);
  const summary = summariseRoom(home(all), "r");
  assert.equal(summary.lightsOn, 2);
  assert.deepEqual(summary.lightIds, ["light.a", "light.b"]);
  // The order of the list does not matter.
  assert.deepEqual(counted(group("both", ["a", "b"]), lamp("b"), lamp("a")), ["b", "a"]);
});

test("a group stays while one of its lamps does not count in the same list", () => {
  assert.deepEqual(counted(lamp("a"), lamp("b", { hidden: true }), group("g", ["a", "b"])), [
    "a",
    "g",
  ]);
  assert.deepEqual(counted(lamp("a"), lamp("b", { areaId: "other" }), group("g", ["a", "b"])), [
    "a",
    "g",
  ]);
  assert.deepEqual(counted(lamp("a"), lamp("b", { areaId: null }), group("g", ["a", "b"])), [
    "a",
    "g",
  ]);
  assert.deepEqual(counted(lamp("a"), lamp("b", { category: "config" }), group("g", ["a", "b"])), [
    "a",
    "g",
  ]);
});

test("an id that is not in the house is no lamp: it does not keep the group", () => {
  assert.deepEqual(counted(lamp("a"), group("g", ["a", "gone"])), ["a"]);
  // But a group of which no lamp is known says nothing about its lamps, so it stays.
  assert.deepEqual(counted(lamp("a"), group("g", ["gone"])), ["a", "g"]);
  assert.deepEqual(counted(lamp("a"), group("g", [])), ["a", "g"]);
});

test("a lamp that is unavailable or has no state still counts itself, so its group does not", () => {
  const members = ["a", "b", "c"];
  const all = [
    lamp("a"),
    lamp("b", {}, "unavailable"),
    lamp("c", { noState: true }),
    group("g", members),
  ];
  assert.deepEqual(counted(...all), members);
  assert.equal(summariseRoom(home(all), "r").lightsUnavailable, 2);
});

test("groups inside groups are followed to their lamps", () => {
  const all = [lamp("a"), lamp("b"), group("inner", ["a", "b"]), group("outer", ["inner"])];
  assert.deepEqual(counted(...all), ["a", "b"]);
  // The inner group is in another room; its lamps are all here.
  assert.deepEqual(
    counted(lamp("a"), group("inner", ["a"], { areaId: "other" }), group("outer", ["inner"])),
    ["a"],
  );
});

test("a group that is the only light stands in, and of two over the same hidden lamps one does", () => {
  const hidden = [lamp("a", { hidden: true }), lamp("b", { hidden: true })];
  assert.deepEqual(counted(...hidden, group("g", ["a", "b"])), ["g"]);
  assert.deepEqual(counted(...hidden, group("one", ["a", "b"]), group("two", ["b", "a"])), ["one"]);
  // The larger one goes last, and stays because it has a lamp that the smaller one has not.
  assert.deepEqual(counted(...hidden, group("large", ["a", "b"]), group("small", ["a"])), [
    "large",
    "small",
  ]);
  assert.deepEqual(
    counted(...hidden, group("outer", ["inner"]), group("inner", ["a", "b"])).length,
    1,
  );
});

test("a member that is no light keeps the group, and groups in a circle end", () => {
  const lock = entity("lock.front", "locked", {}, { areaId: "r" });
  assert.deepEqual(counted(lamp("a"), lock, group("g", ["a", "lock.front"])), ["a", "g"]);
  assert.deepEqual(counted(lamp("a"), group("x", ["y"]), group("y", ["x"])), ["a", "x", "y"]);
  assert.deepEqual(counted(lamp("a"), group("x", ["y", "a"]), group("y", ["x"])), ["a"]);
});

test("groups in a circle that also hold lamps give each lamp once", () => {
  const circle = (b: EntityOptions) =>
    counted(lamp("a"), lamp("b", b), group("x", ["y", "a"]), group("y", ["x", "b"]));
  assert.deepEqual(circle({}), ["a", "b"]);
  // One hidden lamp: exactly one of the two groups stands in for it.
  assert.deepEqual(circle({ hidden: true }), ["a", "x"]);
  // A circle below the group that is asked about does not come back to that group itself.
  const below = [
    group("x", ["y", "a"], { hidden: true }),
    group("y", ["x", "b"], { hidden: true }),
  ];
  assert.deepEqual(counted(lamp("a"), lamp("b"), ...below, group("top", ["x"])), ["a", "b"]);
});

test("a group that lists more than one walk looks at stays, and a deep one is followed", () => {
  const chain = (end: EntityOptions) => {
    const all = [lamp("a"), lamp("end", end)];
    for (let i = 0; i < 30; i += 1)
      all.push(group(`g${i}`, [i === 29 ? "end" : `g${i + 1}`, "a"], { hidden: i > 0 }));
    return counted(...all);
  };
  assert.deepEqual(chain({}), ["a", "end"]);
  assert.deepEqual(chain({ hidden: true }), ["a", "g0"]);
  // Two groups of the largest size inside one: more than one walk looks at.
  const many = Array.from({ length: MAX_GROUP_MEMBERS }, (_, i) => lamp(`m${i}`));
  const ids = many.map((e) => e.id);
  assert.ok(!counted(...many, group("g", ids)).includes("g"));
  assert.ok(counted(...many, group("in", ids), group("g", ["in", ...ids])).includes("g"));
});

test("no lamp of the room drops out: every lamp counts itself or is below a group that counts", () => {
  // Every way to put three lamps in or out of sight, with every pair of groups over them.
  const names = ["a", "b", "c"];
  const sets = [["a"], ["a", "b"], ["b", "c"], ["a", "b", "c"], ["a", "one"]];
  for (let sight = 0; sight < 8; sight += 1)
    for (const one of sets.slice(0, 4))
      for (const two of sets) {
        const got = counted(
          ...names.map((n, i) => lamp(n, { hidden: (sight & (1 << i)) !== 0 })),
          group("one", one),
          group("two", two),
        );
        const reach = (list: readonly string[]): string[] =>
          list.flatMap((n) => (n === "one" ? reach(one) : n === "two" ? reach(two) : [n]));
        const visible = names.filter((_, i) => (sight & (1 << i)) === 0);
        const want = new Set([...visible, ...reach(["one", "two"])]);
        const what = `${sight} ${one} ${two}: ${got}`;
        assert.deepEqual(new Set(reach(got)), want, what);
        if (visible.length === 3) assert.deepEqual(got, names, what);
      }
});
