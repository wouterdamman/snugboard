// Settings in the model (docs/contracts/2.1-settings.md, section 6): merging, order, hidden rooms
// and hostile input. Invented names only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildHome } from "../../../src/data/model.ts";
import { mergeSettings, sameSettings, withSettings } from "../../../src/data/settings.ts";
import { area, entity, floor, snapshotOf } from "./support/snapshots.ts";

const home = snapshotOf({
  floors: [floor("ground", 0), floor("top", 1)],
  areas: [
    area("hall", { floorId: "ground" }),
    area("kitchen", { floorId: "ground" }),
    area("living", { floorId: "ground" }),
    area("bed", { floorId: "top" }),
    area("bath", { floorId: "top" }),
    area("shed"),
  ],
  entities: [
    entity("light.bath", "on", {}, { areaId: "bath" }),
    entity("binary_sensor.bath", "on", { device_class: "smoke" }, { areaId: "bath" }),
  ],
});

const rooms = (house: unknown, user?: unknown) =>
  buildHome(withSettings(home, mergeSettings(house, user))).floors.map((group) => group.roomIds);
const hide = (...ids: string[]) => Object.fromEntries(ids.map((id) => [id, { hidden: true }]));

const AS_IT_WAS = [["hall", "kitchen", "living"], ["bed", "bath"], ["shed"]];

test("without settings everything is as Home Assistant has it", () => {
  assert.deepEqual(
    buildHome(home).floors.map((group) => group.roomIds),
    AS_IT_WAS,
  );
  assert.deepEqual(rooms({}, {}), AS_IT_WAS);
  assert.deepEqual(rooms(undefined), AS_IT_WAS);
});

test("a list says what comes first on its floor, and the rest follows", () => {
  assert.deepEqual(rooms({ rooms_order: ["bath", "living"] }), [
    ["living", "hall", "kitchen"],
    ["bath", "bed"],
    ["shed"],
  ]);
});

test("the list of the user is applied on the order of the house", () => {
  assert.deepEqual(rooms({ rooms_order: ["living"] }, { rooms_order: ["kitchen"] })[0], [
    "kitchen",
    "living",
    "hall",
  ]);
  // A house order that comes later still reaches a user who listed other rooms.
  assert.deepEqual(rooms({ rooms_order: ["bath"] }, { rooms_order: ["kitchen"] })[1], [
    "bath",
    "bed",
  ]);
});

test("a hidden room is not in the lists, and a user can show what the house hides", () => {
  assert.deepEqual(rooms({ rooms: hide("kitchen", "shed") }), [
    ["hall", "living"],
    ["bed", "bath"],
  ]);
  assert.deepEqual(
    rooms({ rooms: hide("kitchen", "shed") }, { rooms: { kitchen: { hidden: false } } }),
    [
      ["hall", "kitchen", "living"],
      ["bed", "bath"],
    ],
  );
  assert.deepEqual(rooms({}, { rooms: hide("hall") })[0], ["kitchen", "living"]);
});

test("T33: a hidden room keeps its page and everything that security shows", () => {
  const model = buildHome(withSettings(home, mergeSettings({ rooms: hide("bath") })));
  assert.equal(model.rooms.get("bath")?.items.length, 2);
  assert.deepEqual(
    model.safety.map((item) => item.id),
    ["binary_sensor.bath"],
  );
  assert.deepEqual(model.unassigned, []);
});

test("ids that this home does not have, or has not any more, change nothing", () => {
  assert.deepEqual(rooms({ rooms_order: ["gone"], rooms: hide("gone") }), AS_IT_WAS);
});

test("hostile settings are ignored and never throw", () => {
  const words = ["__proto__", "constructor", "toString", "hasOwnProperty"];
  for (const wrong of [null, 5, "x", [], () => 1, Symbol("x")]) {
    assert.deepEqual(rooms(wrong, wrong), AS_IT_WAS);
    assert.deepEqual(rooms({ rooms_order: wrong, rooms: wrong }), AS_IT_WAS);
    assert.deepEqual(rooms({ rooms_order: [wrong], rooms: { hall: wrong } }), AS_IT_WAS);
    assert.deepEqual(rooms({ rooms: { hall: { hidden: wrong } } }), AS_IT_WAS);
  }
  const parsed = JSON.parse(`{"rooms_order": ${JSON.stringify(words)},
    "rooms": {"__proto__": {"hidden": true}, "constructor": {"hidden": true}}}`);
  assert.deepEqual(rooms(parsed), AS_IT_WAS);
  const { hiddenRooms } = mergeSettings(parsed);
  assert.deepEqual(Array.from(hiddenRooms).sort(), ["__proto__", "constructor"]);
  assert.equal(({} as { hidden?: unknown }).hidden, undefined);
});

test("rooms with hostile ids can be ordered and hidden like any other", () => {
  const odd = snapshotOf({ areas: [area("a"), area("__proto__"), area("constructor")] });
  const settings = mergeSettings(
    JSON.parse('{"rooms_order": ["constructor"], "rooms": {"__proto__": {"hidden": true}}}'),
  );
  assert.deepEqual(buildHome(withSettings(odd, settings)).floors[0]?.roomIds, ["constructor", "a"]);
});

test("a preview draws other settings and leaves the home and its things as they are", () => {
  const model = buildHome(home);
  const draft = withSettings(home, mergeSettings({}, { rooms_order: ["living"] }));
  const preview = buildHome(draft, model);
  assert.equal(home.settings, undefined);
  assert.equal(preview.floors[0]?.roomIds[0], "living");
  assert.equal(preview.rooms.get("bath"), model.rooms.get("bath"));
  assert.equal(preview.items.get("light.bath"), model.items.get("light.bath"));
});

test("the same settings in other words count as the same", () => {
  const a = mergeSettings({ rooms_order: ["a", "b"], rooms: hide("x", "y") });
  const same = mergeSettings({ rooms: hide("y") }, { rooms_order: ["a", "b"], rooms: hide("x") });
  assert.ok(sameSettings(a, same));
  assert.ok(!sameSettings(a, mergeSettings({ rooms_order: ["b", "a"], rooms: hide("x", "y") })));
  assert.ok(!sameSettings(a, mergeSettings({ rooms_order: ["a", "b"], rooms: hide("x") })));
});
