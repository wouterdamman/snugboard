// The heading of a group of rooms: a home without floors says "Rooms" on every page, as the home does.
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildHome } from "../../../src/data/model.ts";
import { floorHeading } from "../../../src/pages/heading.ts";
import { area, floor, snapshotOf } from "../data/support/snapshots.ts";

const words = { rooms: "Rooms", otherRooms: "Other rooms" };

test("the only group without a name is Rooms", () => {
  const model = buildHome(snapshotOf({ areas: [area("a"), area("b")] }));
  assert.equal(model.floors.length, 1);
  const [only] = model.floors;
  assert.ok(only);
  assert.equal(floorHeading(only, model, words), "Rooms");
});

test("rooms without a floor next to floors are Other rooms, and a floor keeps its name", () => {
  const model = buildHome(
    snapshotOf({
      floors: [floor("f", 0, "Ground")],
      areas: [area("a", { floorId: "f" }), area("b")],
    }),
  );
  assert.deepEqual(
    model.floors.map((group) => floorHeading(group, model, words)),
    ["Ground", "Other rooms"],
  );
});

test("an empty floor does not make the loose rooms Other rooms", () => {
  const model = buildHome(snapshotOf({ floors: [floor("f", 0, "Ground")], areas: [area("b")] }));
  const loose = model.floors.find((group) => group.id === null);
  assert.ok(loose);
  assert.equal(floorHeading(loose, model, words), "Rooms");
});
