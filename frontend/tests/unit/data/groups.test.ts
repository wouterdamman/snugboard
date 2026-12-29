import assert from "node:assert/strict";
import { test } from "node:test";
import {
  expandGroup,
  MAX_GROUP_DEPTH,
  MAX_GROUP_MEMBERS,
  membersOf,
} from "../../../src/data/groups.ts";
import { buildHome } from "../../../src/data/model.ts";
import { entity, snapshotOf } from "./support/snapshots.ts";

const lamp = (n: number) => `light.lamp_${n}`;

test("the members are the entries of the attribute entity_id, and nothing else", () => {
  const group = entity("group.a", "on", {
    entity_id: ["light.a", "light.b"],
    members: ["light.c"],
    friendly_name: "light.d",
  });
  assert.deepEqual(membersOf(group), ["light.a", "light.b"]);
  assert.deepEqual(membersOf(entity("group.a", "on", { members: ["light.c"] })), []);
});

test("anything that is not a list of ids gives no members, or only the ids", () => {
  for (const value of ["light.a", 5, null, {}, new Map(), true]) {
    assert.deepEqual(membersOf(entity("group.a", "on", { entity_id: value })), []);
  }
  const junk = entity("group.a", "on", {
    entity_id: [
      "light.a",
      5,
      null,
      "",
      "Light.B",
      "light.<img>",
      ["light.c"],
      {},
      "light.a",
      "group.a",
      "light.d",
    ],
  });
  assert.deepEqual(membersOf(junk), ["light.a", "light.d"], "no junk, no doubles, never itself");
  assert.deepEqual(membersOf(entity("group.a", "on", {}, { noState: true })), []);
});

test("a group with 5,000 members keeps 1,000 and finishes at once", () => {
  const list = Array.from({ length: 5000 }, (_, n) => lamp(n));
  const group = entity("group.big", "on", { entity_id: list });
  const started = performance.now();
  const members = membersOf(group);
  assert.equal(members.length, MAX_GROUP_MEMBERS);
  assert.equal(members[0], lamp(0));
  assert.equal(members[999], lamp(999));
  const model = buildHome(snapshotOf({ entities: [group, ...list.map((id) => entity(id))] }));
  assert.equal(model.items.get("group.big")?.members.length, MAX_GROUP_MEMBERS);
  assert.ok(performance.now() - started < 1000);
  // A list of a million junk entries is not walked to the end.
  const junk = entity("group.junk", "on", { entity_id: new Array(1_000_000).fill(5) });
  const before = performance.now();
  assert.deepEqual(membersOf(junk), []);
  assert.ok(performance.now() - before < 200);
});

test("groups that list each other end where they come back", () => {
  const model = buildHome(
    snapshotOf({
      entities: [
        entity("group.a", "on", { entity_id: ["group.b", "light.x"] }),
        entity("group.b", "on", { entity_id: ["group.c"] }),
        entity("group.c", "on", { entity_id: ["group.a", "group.b", "light.y"] }),
        entity("light.x"),
        entity("light.y"),
      ],
    }),
  );
  assert.deepEqual(
    expandGroup(model, "group.a").map((item) => item.id),
    ["group.b", "light.x", "group.c", "light.y"],
  );
});

test("an expansion goes ten levels deep and no further", () => {
  const entities = [];
  for (let level = 0; level < 15; level += 1) {
    entities.push(entity(`group.g${level}`, "on", { entity_id: [`group.g${level + 1}`] }));
  }
  entities.push(entity("group.g15", "on", { entity_id: ["light.deep"] }), entity("light.deep"));
  const model = buildHome(snapshotOf({ entities }));
  const found = expandGroup(model, "group.g0").map((item) => item.id);
  assert.equal(MAX_GROUP_DEPTH, 10);
  assert.equal(found.length, MAX_GROUP_DEPTH);
  assert.equal(found[found.length - 1], "group.g10");
  assert.ok(!found.includes("light.deep"));
});

test("an expansion of a huge group is capped and a missing member is left out", () => {
  const list = Array.from({ length: 1000 }, (_, n) => lamp(n));
  const group = entity("group.big", "on", { entity_id: ["light.missing", ...list] });
  const model = buildHome(snapshotOf({ entities: [group, ...list.map((id) => entity(id))] }));
  const found = expandGroup(model, "group.big");
  assert.ok(found.length <= MAX_GROUP_MEMBERS);
  assert.ok(!found.some((item) => item.id === "light.missing"));
  assert.deepEqual(expandGroup(model, "group.nothing"), []);
});

test("groups inside groups, 1,000 each, stay bounded in time", () => {
  const entities = [];
  const roots: string[] = [];
  for (let g = 0; g < 50; g += 1) {
    roots.push(`group.child_${g}`);
    entities.push(
      entity(`group.child_${g}`, "on", {
        entity_id: [...roots, ...Array.from({ length: 200 }, (_, n) => lamp(n))],
      }),
    );
  }
  entities.push(entity("group.top", "on", { entity_id: roots }));
  for (let n = 0; n < 200; n += 1) entities.push(entity(lamp(n)));
  const model = buildHome(snapshotOf({ entities }));
  const started = performance.now();
  const found = expandGroup(model, "group.top");
  assert.ok(found.length <= MAX_GROUP_MEMBERS);
  assert.ok(performance.now() - started < 500);
});
