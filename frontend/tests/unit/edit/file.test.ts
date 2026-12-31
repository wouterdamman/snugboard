// What a file with settings changes, and why one is refused (docs/contracts/2.7b-file-page.md).
import assert from "node:assert/strict";
import { test } from "node:test";
import { fileChanges, missingIds, personal, wrongWith } from "../../../src/edit/file.ts";
import type { Layer } from "../../../src/edit/layers.ts";

const refused = (...errors: object[]) => wrongWith({ code: "invalid_settings", errors });

test("what a layer has that can say something about a person", () => {
  assert.deepEqual(personal({}), { names: 0, easier: false });
  assert.deepEqual(personal({ theme: "grey", rooms: { hall: { hidden: true } } }), {
    names: 0,
    easier: false,
  });
  assert.deepEqual(
    personal({ text_scale: 120, rooms: { hall: { name: "a" } }, items: { x: { name: "b" } } }),
    { names: 2, easier: true },
  );
});

test("changes are what somebody sees: with what the house says under both", () => {
  const house: Layer = {
    theme: "grey",
    rooms: { attic: { hidden: true }, hall: { name: "Entry" } },
  };
  const before: Layer = {
    rooms_order: ["hall"],
    rooms: { attic: { hidden: false }, bath: { hidden: true } },
    items: { "light.a": { name: "Mine" } },
  };
  const after: Layer = {
    theme: "grey",
    rooms_order: ["hall"],
    rooms: { hall: { name: "Entry", items_order: ["light.b"] } },
    items: { "light.b": { name: "New", hidden: true } },
  };
  assert.deepEqual(fileChanges(before, after, house), {
    // The house has the same background already.
    look: false,
    order: false,
    modules: false,
    hidden: { rooms: ["attic"], items: ["light.b"] },
    shown: { rooms: ["bath"], items: [] },
    renamed: [
      { group: "items", id: "light.a", name: null },
      { group: "items", id: "light.b", name: "New" },
    ],
    pages: ["hall"],
  });
  const same = fileChanges(after, after, house);
  assert.deepEqual(
    [same.look, same.order, same.renamed.length, same.pages.length],
    [false, false, 0, 0],
  );
  assert.equal(fileChanges({}, { accent: "#4fb3e8" }, {}).look, true);
  assert.equal(fileChanges({}, { rooms_order: ["a"] }, {}).order, true);
});

test("an id called __proto__ is one like any other", () => {
  const after = JSON.parse('{"rooms": {"__proto__": {"hidden": true}}}') as Layer;
  assert.deepEqual(fileChanges({}, after, {}).hidden.rooms, ["__proto__"]);
  assert.deepEqual(fileChanges(after, {}, {}).shown.rooms, ["__proto__"]);
});

test("a warning leads to its id, once", () => {
  const settings = {
    rooms_order: ["hall", "elsewhere"],
    rooms: { elsewhere: { extra_items: ["light.x"] }, "a/b~c": {} },
  };
  const paths = [
    "/rooms_order/1",
    "/rooms/elsewhere",
    "/rooms/elsewhere/extra_items/0",
    "/rooms/a~1b~0c",
    "/rooms/gone_and_cut...",
  ];
  assert.deepEqual(
    missingIds(
      settings,
      paths.map((path) => ({ path })),
    ),
    ["elsewhere", "light.x", "a/b~c", "gone_and_cut..."],
  );
  for (const strange of [null, "x", [null, 1, {}, { path: 3 }, { path: "" }]])
    assert.deepEqual(missingIds(settings, strange), []);
});

test("why a file is refused", () => {
  const cases: [string, object][] = [
    ["newer", { path: "/snugboard_settings", code: "newer" }],
    ["notAFile", { path: "/snugboard_settings", code: "older" }],
    ["notAFile", { path: "/snugboard_settings", code: "wrong_type" }],
    ["notAFile", { path: "/left_out", code: "not_one_of" }],
    ["notAFile", { path: "", code: "not_a_file" }],
    ["notAFile", { path: "", code: "unknown_key" }],
    ["tooLarge", { path: "", code: "too_large" }],
    ["safety", { path: "/deliberate", code: "unknown_key" }],
    ["safety", { path: "/silent_after_hours", code: "unknown_key" }],
    ["settings", { path: "/theme", code: "not_one_of" }],
  ];
  for (const [problem, error] of cases) assert.equal(refused(error)?.problem, problem);
  assert.deepEqual(
    refused({ path: "/theme", code: "x" }, { path: "/rooms/a", code: "y" })?.places,
    ["/theme", "/rooms/a"],
  );
  // Not about the file.
  for (const error of [null, "x", { code: "too_fast" }, { code: "invalid_settings" }])
    assert.equal(wrongWith(error), null);
});
