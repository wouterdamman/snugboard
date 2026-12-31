// The safety settings as plain data (docs/contracts/2.5b-safety.md): what can be chosen, what is
// stored, and the rule about less safe that the demo shares with the integration.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { weakerSafety } from "../../../demo/settings.ts";
import { buildHome } from "../../../src/data/model.ts";
import { type Layer, rebase, SAFETY_LISTS } from "../../../src/edit/layers.ts";
import {
  candidates,
  hoursIn,
  isSwitch,
  lessSafe,
  listed,
  withHours,
  withListed,
} from "../../../src/edit/safety.ts";
import { WORDS as enSafety } from "../../../src/i18n/en-safety.ts";
import { WORDS as nlSafety } from "../../../src/i18n/nl-safety.ts";
import { entity, snapshotOf } from "../data/support/snapshots.ts";

const model = buildHome(
  snapshotOf({
    entities: [
      entity("switch.pump", "off"),
      entity("button.gate", "unknown"),
      entity("light.lamp", "off"),
      entity("cover.blind", "open", { device_class: "blind" }),
      entity("cover.garage", "closed", { device_class: "garage" }),
      entity("cover.mystery", "closed"),
      entity("lock.front", "locked"),
      entity("valve.water", "open"),
      entity("sensor.power", "12"),
      entity("binary_sensor.pantry", "off", { device_class: "door" }),
      entity("binary_sensor.roof", "off", { device_class: "window" }),
      entity("binary_sensor.smoke", "off", { device_class: "smoke" }),
      entity("binary_sensor.motion", "off", { device_class: "motion" }),
    ],
  }),
);
const ids = (list: Parameters<typeof candidates>[1]) => candidates(model, list).map(({ id }) => id);

test("asks first: what can open something and does not ask by its kind", () => {
  assert.deepEqual(ids("deliberate"), ["button.gate", "switch.pump", "cover.blind", "light.lamp"]);
});

test("a likely name comes first and decides nothing else, blinds and lamps come after every switch", () => {
  const lamps = Array.from({ length: 60 }, (_, index) => entity(`light.lamp_${index}`, "off"));
  const blinds = Array.from({ length: 40 }, (_, index) =>
    entity(`cover.blind_${index}`, "open", { device_class: "blind" }),
  );
  const house = buildHome(
    snapshotOf({
      entities: [
        ...lamps,
        ...blinds,
        entity("light.gate", "off", {}, { name: "Gate light" }),
        entity("cover.garage", "closed", { device_class: "garage" }),
        entity("switch.pump", "off", {}, { name: "Pump" }),
        entity("script.poort", "off", {}, { name: "Poort open" }),
        entity("button.x", "unknown", {}, { name: "Garage" }),
      ],
    }),
  );
  const all = candidates(house, "deliberate");
  assert.deepEqual(
    all.slice(0, 4).map(({ id }) => id),
    ["button.x", "script.poort", "switch.pump", "light.gate"],
  );
  // Everything but the garage door, which asks by its kind.
  assert.equal(all.length, 104);
  assert.equal(all.filter(isSwitch).length, 3);
});

test("inside is for doors and windows, the other lists for what the Security page is about", () => {
  assert.deepEqual(ids("inside"), ["binary_sensor.pantry", "binary_sensor.roof"]);
  const watched = [
    "cover.garage",
    "cover.mystery",
    "lock.front",
    "valve.water",
    "binary_sensor.pantry",
    "binary_sensor.roof",
    "binary_sensor.smoke",
  ];
  assert.deepEqual(ids("not_watched"), watched);
  assert.deepEqual(ids("expected"), watched);
});

test("a list is stored in order and without doubles, and an empty one not at all", () => {
  let layer: Layer = withListed({}, "expected", ["b.b", "a.a"], true);
  assert.deepEqual(layer, { expected: ["a.a", "b.b"] });
  layer = withListed(layer, "expected", ["b.b"], true);
  assert.deepEqual(layer, { expected: ["a.a", "b.b"] });
  layer = withListed(layer, "expected", ["__proto__"], true);
  assert.deepEqual(listed(layer, "expected"), ["__proto__", "a.a", "b.b"]);
  assert.deepEqual(withListed(layer, "expected", ["__proto__", "a.a", "b.b"], false), {});
  assert.deepEqual(listed({ inside: "x" }, "inside"), []);
  assert.deepEqual(listed({ inside: [1, "a.b", null] }, "inside"), ["a.b"]);
});

test("the normal number of hours is not stored", () => {
  assert.deepEqual(withHours({}, 48), { silent_after_hours: 48 });
  assert.deepEqual(withHours({ silent_after_hours: 48 }, 24), {});
  assert.equal(hoursIn({}), 24);
  assert.equal(hoursIn({ silent_after_hours: 5 }), 5);
  assert.equal(hoursIn({ silent_after_hours: "5" }), 24);
});

test("a line about less safe is read by its list, and a strange one is none", () => {
  assert.deepEqual(lessSafe("deliberate/switch.gate"), { list: "deliberate", id: "switch.gate" });
  assert.deepEqual(lessSafe("inside/a/b"), { list: "inside", id: "a/b" });
  for (const what of ["silent_after_hours", "", "/x", "constructor/x", "toString"])
    assert.equal(lessSafe(what), null, what);
});

test("the demo has the same rule about less safe as the integration", () => {
  const file = new URL("../../../../tests/unit/fixtures/settings/less-safe.json", import.meta.url);
  const cases = JSON.parse(readFileSync(file, "utf8")) as { old: Layer; new: Layer; weaker: [] }[];
  assert.ok(cases.length > 5);
  for (const one of cases) assert.deepEqual(weakerSafety(one.old, one.new), one.weaker);
});

test("two administrators at once: what the other one put on a list stays on it", () => {
  const base = { expected: ["a", "b"], deliberate: ["x"] };
  const mine = { expected: ["b", "c"], deliberate: ["x"] };
  const theirs = { expected: ["a", "b", "d"], deliberate: ["x", "y"] };
  assert.deepEqual(rebase(base, mine, theirs), {
    expected: ["b", "c", "d"],
    deliberate: ["x", "y"],
  });
  // Taken off here and there is off, and an empty list is not stored.
  assert.deepEqual(rebase({ inside: ["a"] }, {}, { inside: ["a"] }), {});
});

test("every list has its words, and nothing says that the house is safe", () => {
  for (const words of [enSafety, nlSafety]) {
    for (const list of SAFETY_LISTS) {
      const { title, text, none, less } = words.lists[list];
      for (const part of [title, text, none]) assert.ok(part.length > 0);
      assert.ok(less("<b>x</b>").startsWith("<b>x</b>: "), "a name is only text");
    }
    for (const count of [0, 1, 2]) assert.ok(words.chosen(count).length > 0);
    assert.notEqual(words.old.option(24), words.old.option(48));
  }
});
