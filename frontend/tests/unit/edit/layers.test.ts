// Changes to a layer as plain data (docs/contracts/2.3a-edit-base.md, section 2). Invented ids.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  type Layer,
  otherChanges,
  put,
  rebase,
  same,
  withRoomHidden,
  withRoomsOrder,
  withSetting,
} from "../../../src/edit/layers.ts";

const parse = (text: string) => JSON.parse(text) as Layer;

test("same settings are the same whatever the order of the keys, and a list has an order", () => {
  assert.ok(same({ a: 1, b: { c: [1, 2] } }, { b: { c: [1, 2] }, a: 1 }));
  assert.ok(!same({ a: [1, 2] }, { a: [2, 1] }));
  assert.ok(!same({ a: [1] }, { a: { 0: 1 } }));
  assert.ok(!same({ a: undefined }, { b: undefined }));
  assert.ok(!same({}, { a: 1 }));
  assert.ok(!same(null, {}));
  // A key that only the prototype has is not there.
  assert.ok(!same({ toString: 1 }, { other: 1 }));
  assert.ok(!same(parse('{"__proto__":{"a":1}}'), parse('{"x":{"a":1}}')));
});

test("another person's changes stay, and mine come on top", () => {
  const base = { rooms_order: ["a", "b"], rooms: { a: { hidden: true } }, theme: "black" };
  const mine = { rooms_order: ["b", "a"], rooms: { a: { hidden: true }, c: { hidden: true } } };
  const theirs = {
    rooms_order: ["a"],
    rooms: { a: { hidden: true, name: "Study" } },
    theme: "white",
  };
  assert.deepEqual(rebase(base, mine, theirs), {
    rooms_order: ["b", "a"],
    rooms: { a: { hidden: true, name: "Study" }, c: { hidden: true } },
    // I took the theme away, they changed it: the last one who looks decides, and that is me.
  });
});

test("what I took away goes, and what they added in the same place stays", () => {
  const base = { rooms: { a: { hidden: true }, b: { hidden: true } } };
  const theirs = { rooms: { a: { hidden: true, name: "Study" }, b: { hidden: true } } };
  assert.deepEqual(rebase(base, {}, theirs), { rooms: { a: { name: "Study" } } });
  // They took away everything: only my own change is left.
  const mine = { rooms: { a: { hidden: true }, b: { hidden: true, name: "Den" } } };
  assert.deepEqual(rebase(base, mine, {}), { rooms: { b: { name: "Den" } } });
});

test("nothing changed by me is exactly theirs, and nothing changed by them is exactly mine", () => {
  const some = { rooms: { a: { hidden: true } }, rooms_order: ["a"] };
  const other = { rooms: { b: { hidden: false } } };
  assert.deepEqual(rebase(some, some, other), other);
  assert.deepEqual(rebase(some, other, some), other);
});

test("no function changes what it gets", () => {
  const freeze = <T>(value: T): T => {
    if (typeof value === "object" && value !== null) Object.values(value).forEach(freeze);
    return Object.freeze(value);
  };
  const base = freeze({ rooms: { a: { hidden: true } }, rooms_order: ["a"] });
  const mine = freeze({ rooms: { b: { hidden: true } } });
  rebase(base, mine, freeze({ rooms: { a: { hidden: true } }, theme: "grey" }));
  withRoomHidden(base, mine, "a", false);
  withRoomsOrder(base, []);
});

test("a room that the layer below hides is shown with false, else nothing is stored", () => {
  const below = { rooms: { attic: { hidden: true } } };
  assert.deepEqual(withRoomHidden({}, below, "attic", false), {
    rooms: { attic: { hidden: false } },
  });
  assert.deepEqual(withRoomHidden({}, below, "attic", true), {});
  assert.deepEqual(withRoomHidden({}, {}, "hall", true), { rooms: { hall: { hidden: true } } });
  assert.deepEqual(withRoomHidden({ rooms: { hall: { hidden: true } } }, {}, "hall", false), {});
  // Another setting of the room stays.
  const named = { rooms: { hall: { hidden: true, name: "Entry" } } };
  assert.deepEqual(withRoomHidden(named, {}, "hall", false), {
    rooms: { hall: { name: "Entry" } },
  });
});

test("no order is no key", () => {
  assert.deepEqual(withRoomsOrder({ rooms_order: ["a"] }, []), {});
  assert.deepEqual(withRoomsOrder({}, ["a"]), { rooms_order: ["a"] });
});

test("ids with the name of something of JavaScript are plain data", () => {
  for (const id of ["__proto__", "constructor", "toString"]) {
    const layer = withRoomHidden({}, {}, id, true);
    assert.equal(JSON.stringify(layer), `{"rooms":{"${id}":{"hidden":true}}}`);
    assert.deepEqual(withRoomHidden(layer, {}, id, false), {});
    const theirs = parse(`{"rooms":{"${id}":{"name":"x"}}}`);
    assert.equal(
      JSON.stringify(rebase({}, layer, theirs)),
      `{"rooms":{"${id}":{"name":"x","hidden":true}}}`,
    );
    assert.equal(JSON.stringify(put({ [id]: 1 }, id, undefined)), "{}");
  }
  assert.equal(({} as { hidden?: unknown }).hidden, undefined);
});

test("what somebody else changed: named per thing, and whether mine replaces it", () => {
  const base = { rooms_order: ["a", "b"], rooms: { a: { hidden: true } } };
  const theirs = { rooms_order: ["b", "a"], rooms: { c: { hidden: true } } };
  assert.deepEqual(otherChanges(base, base, theirs, {}), [
    { what: "order", mine: false },
    { what: "shown", room: "a", mine: false },
    { what: "hidden", room: "c", mine: false },
  ]);
  const mine = { rooms_order: ["a"], rooms: { a: { hidden: true }, c: { hidden: false } } };
  assert.deepEqual(otherChanges(base, mine, theirs, {}), [
    { what: "order", mine: true },
    { what: "shown", room: "a", mine: false },
    { what: "hidden", room: "c", mine: true },
  ]);
  // Both did the same: nobody loses anything.
  assert.deepEqual(otherChanges(base, theirs, theirs, {})[0], { what: "order", mine: false });
  assert.deepEqual(otherChanges(base, mine, base, {}), []);
});

test("a layer that says nothing about a room any more: the layer below says what it is", () => {
  const below = { rooms: { a: { hidden: true } } };
  assert.deepEqual(otherChanges({ rooms: { a: { hidden: false } } }, {}, {}, below), [
    { what: "hidden", room: "a", mine: false },
  ]);
});

test("what has no words of its own is said once, and hostile keys are plain data", () => {
  const theirs = parse('{"new_thing":1,"rooms":{"__proto__":{"hidden":true},"a":{"name":"X"}}}');
  assert.deepEqual(otherChanges({}, {}, theirs, {}), [
    { what: "hidden", room: "__proto__", mine: false },
    { what: "other", mine: false },
  ]);
  assert.equal(({} as { hidden?: unknown }).hidden, undefined);
});

test("a change of how it looks is one thing, and mine when both chose something for the same key", () => {
  const base = { theme: "white" };
  const theirs = { theme: "grey", accent: "#112233", text_scale: 120 };
  assert.deepEqual(otherChanges(base, base, theirs, {}), [{ what: "look", mine: false }]);
  assert.deepEqual(otherChanges(base, { ...base, accent: "#445566" }, theirs, {}), [
    { what: "look", mine: true },
  ]);
  assert.deepEqual(rebase(base, { ...base, accent: "#445566" }, theirs), {
    ...theirs,
    accent: "#445566",
  });
});

test("a setting of the look is stored only when the layer below says something else", () => {
  const dark = { theme: "grey" };
  assert.deepEqual(withSetting({}, {}, "theme", "white", "device"), { theme: "white" });
  assert.deepEqual(withSetting({ theme: "white" }, {}, "theme", "device", "device"), {});
  assert.deepEqual(withSetting({ theme: "white" }, dark, "theme", "grey", "device"), {});
  // Back to the device over a choice of the house has to be said.
  assert.deepEqual(withSetting({}, dark, "theme", "device", "device"), { theme: "device" });
  const house = { reduce_motion: true };
  assert.deepEqual(withSetting({}, house, "reduce_motion", false, false), { reduce_motion: false });
});
