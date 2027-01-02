// The controls (docs/contracts/3.3a-controls.md): what becomes one, what asks first, and which values a source
// takes. The card itself is tested in the browser.
import assert from "node:assert/strict";
import { test } from "node:test";
import { controlsFor, NOT_ASKED, withControls } from "../../demo/controls.ts";
import { createDefaultHouse } from "../../demo/houses/default.ts";
import { deliberateActionKey } from "../../src/cards/base/deliberate-actions.ts";
import { planDeliberate } from "../../src/cards/base/deliberate-plan.ts";
import { cardTagFor, isRow } from "../../src/cards/card-for.ts";
import { partOf } from "../../src/cards/card-parts.ts";
import { CONTROL_WORDS } from "../../src/cards/items/control-words.ts";
import { buildHome } from "../../src/data/model.ts";
import { groupsOf } from "../../src/data/order.ts";
import { mergeSettings, safetyOf } from "../../src/data/settings.ts";
import { controlsIn } from "../../src/edit/room.ts";
import { candidates } from "../../src/edit/safety.ts";
import "../../src/home/action-data.ts";
import { MAX_OPTIONS, optionsOf, rangeOf } from "../../src/home/control-data.ts";
import {
  assertActionShape,
  assertDeliberate,
  createIntentLedger,
  requiresDeliberateAction,
  setDataRules,
} from "../../src/home/deliberate.ts";
import type { ActionData, Entity } from "../../src/home/types.ts";
import { moduleOptions } from "../../src/modules/options.ts";
import { entity, snapshotOf } from "./data/support/snapshots.ts";

const KINDS = [
  "input_boolean",
  "input_button",
  "input_number",
  "input_select",
  "button",
  "number",
  "select",
  "scene",
  "script",
  "automation",
];
const ASKS = ["scene", "script", "button", "input_button", "automation"];
const MOMENT = "2026-12-29T06:00:00+00:00";
const one = (domain: string) => entity(`${domain}.gate_opener`, domain === "scene" ? MOMENT : "on");
const nowhere = () => undefined;

test("nothing is a control before somebody chose it, whatever its name is", () => {
  const all = [...KINDS, "switch", "lock", "text", "input_datetime"].map(one);
  const home = snapshotOf({ entities: all });
  for (const item of buildHome(home).items.values()) assert.notEqual(item.kind, "control");
  const chosen = all.map(({ id }) => id);
  const settings = mergeSettings({ rooms: { hall: { extra_items: chosen } } });
  const model = buildHome({ ...home, settings });
  const controls = Array.from(model.items.values()).filter(({ kind }) => kind === "control");
  assert.deepEqual(
    controls.map(({ id }) => id),
    KINDS.map((domain) => `${domain}.gate_opener`),
  );
  for (const item of controls) {
    assert.equal(cardTagFor(item), "snugboard-control-card");
    assert.equal(partOf(item), "controls");
    assert.ok(isRow(item));
  }
});

test("the row on Home counts only while the module is on, and the highest layer decides", () => {
  const house = { modules: { controls: { on: true, items: ["script.a", 4, "scene.b"] } } };
  assert.deepEqual(Array.from(mergeSettings(house).controls), ["script.a", "scene.b"]);
  assert.ok(mergeSettings(house).modules);
  const off = { modules: { controls: { on: false } } };
  assert.equal(mergeSettings(house, off).controls.size, 0);
  assert.equal(mergeSettings(house, off).modules, undefined);
  const mine = { modules: { controls: { items: ["scene.c"] } } };
  assert.deepEqual(Array.from(mergeSettings(house, mine).controls), ["scene.c"]);
  const shown = (...layers: readonly unknown[]) => moduleOptions(layers).controls;
  assert.deepEqual(shown(house.modules, mine.modules), { items: ["scene.c"], lamps: false });
  // A layer that says nothing about the lamps leaves what the layer under it says, also when it chose other things.
  const lamps = (on: boolean) => ({ controls: { on: true, lamps: on } });
  assert.deepEqual(shown(lamps(true), mine.modules), { items: ["scene.c"], lamps: true });
  assert.equal(shown(lamps(true), lamps(false))?.lamps, false);
  assert.equal(shown(lamps(false), lamps(true))?.lamps, true);
  for (const strange of [null, 4, "on", { on: true, items: "script.a" }, { on: true }, []])
    assert.equal(mergeSettings({ modules: { controls: strange } }).controls.size, 0);
});

test("a script, a scene, a button and an automation ask until an administrator says otherwise", () => {
  for (const domain of KINDS) {
    const thing = one(domain);
    const asks = (raw?: unknown) =>
      requiresDeliberateAction(thing, nowhere, raw === undefined ? undefined : safetyOf(raw));
    assert.equal(asks(), ASKS.includes(domain), domain);
    assert.equal(asks({}), ASKS.includes(domain), domain);
    assert.equal(asks({ not_asked: [` ${thing.id.toUpperCase()} `] }), false, domain);
    assert.equal(asks({ not_asked: [thing.id], deliberate: [thing.id] }), true, domain);
    assert.equal(requiresDeliberateAction(thing, nowhere, null), true, domain);
  }
});

test("not_asked takes nothing away from a lock, a garage door or a scene with a lock in it", () => {
  const lock = entity("lock.front", "locked");
  const garage = entity("cover.garage", "closed", { device_class: "garage" });
  const scene = (ids: unknown) => entity("scene.night", MOMENT, { entity_id: ids });
  const all = new Map([lock, garage].map((thing) => [thing.id, thing]));
  const asks = (thing: Entity) =>
    requiresDeliberateAction(
      thing,
      (id) => all.get(id),
      safetyOf({ not_asked: ["lock.front", "cover.garage", "scene.night"] }),
    );
  assert.equal(asks(lock), true);
  assert.equal(asks(garage), true);
  assert.equal(asks(scene(["lock.front"])), true);
  assert.equal(asks(scene(["cover.not_here"])), true);
  assert.equal(asks(scene(["script.not_here"])), true);
  assert.equal(asks(scene("lock.front")), true);
  assert.equal(asks(scene(["light.lamp"])), false);
});

test("the dialog knows the action of everything that asks by itself, and no other", () => {
  const services: Record<string, string[]> = {
    script: ["turn_on", "turn_off"],
    automation: ["turn_on", "turn_off"],
    scene: ["turn_on"],
    button: ["press"],
    input_button: ["press"],
  };
  for (const domain of ASKS) {
    const home = snapshotOf({ entities: [one(domain)] });
    for (const service of services[domain] ?? []) {
      const plan = planDeliberate(home, { entityId: `${domain}.gate_opener`, service });
      assert.ok(plan.ok, `${domain}.${service}`);
    }
    for (const service of ["reload", "trigger", "toggle", "turn_of", "set_value"])
      assert.equal(deliberateActionKey(domain, service), null, `${domain}.${service}`);
  }
});

const number = entity("number.power", "20", { min: 10, max: 30, step: 5 });
const select = entity("select.mode", "one", { options: ["one", "two", "", 4, "two"] });

const send = (thing: Entity, service: string, data: ActionData) => () => {
  const action = { entityId: thing.id, service, data };
  assertActionShape(action);
  assertDeliberate(action, thing, nowhere, {
    now: 0,
    freshness: "live",
    ledger: createIntentLedger(),
  });
};

test("a source takes only a number within the limits and an option of the list", () => {
  for (const value of [10, 12.5, 30]) assert.doesNotThrow(send(number, "set_value", { value }));
  for (const value of [9.99, 30.01, -1])
    assert.throws(send(number, "set_value", { value }), /range/);
  for (const value of ["20", Number.NaN, Number.POSITIVE_INFINITY, null])
    assert.throws(send(number, "set_value", { value } as unknown as ActionData), /not valid/);
  assert.doesNotThrow(send(select, "select_option", { option: "two" }));
  for (const option of ["Two", "two ", "three"])
    assert.throws(send(select, "select_option", { option }), /options/);
  for (const data of [
    { value: 20, area_id: "hall" },
    { value: 20, entity_id: "number.other" },
  ])
    assert.throws(send(number, "set_value", data), /not allowed/);
  assert.throws(send(one("script"), "turn_on", { variables: 1 }), /not allowed/);
  assert.throws(send(one("automation"), "turn_off", { stop_actions: false }), /not allowed/);
});

test("limits and options that make no sense give nothing to operate", () => {
  for (const [min, max] of [
    [undefined, 3],
    [3, 3],
    [4, 3],
    ["1", "3"],
    [Number.NEGATIVE_INFINITY, 3],
  ]) {
    const strange = entity("number.strange", "2", { min, max });
    assert.equal(rangeOf(strange), null);
    assert.throws(send(strange, "set_value", { value: 2 }), /range/);
  }
  assert.deepEqual(optionsOf(select), ["one", "two", ""]);
  assert.deepEqual(optionsOf(entity("select.a", "x", { options: "x" })), []);
  assert.deepEqual(optionsOf(entity("select.a", "x", { options: ["a".repeat(256)] })), []);
  const many = Array.from({ length: 5000 }, (_, index) => `option ${index}`);
  assert.equal(optionsOf(entity("select.a", "x", { options: many })).length, MAX_OPTIONS);
});

test("without the rules a source refuses every call with data", async () => {
  const { dataProblem } = await import("../../src/home/action-data.ts");
  setDataRules(undefined);
  try {
    assert.throws(send(number, "set_value", { value: 20 }), /no rules/);
    assert.throws(send(entity("light.a", "on"), "turn_on", {}), /no rules/);
    assert.doesNotThrow(() => assertActionShape({ entityId: "light.a", service: "turn_on" }));
  } finally {
    setDataRules(dataProblem);
  }
});

test("the demo has one of every kind, and they stand in their room once", () => {
  const house = withControls(createDefaultHouse());
  const layer = controlsFor(house);
  const settings = { ...mergeSettings(layer), safety: safetyOf({ not_asked: NOT_ASKED }) };
  const home = { ...snapshotOf({ entities: house.entities, areas: house.areas }), settings };
  const model = buildHome(home);
  const room = house.areas[0]?.id ?? "";
  const items = groupsOf(model, room).flatMap((group) => group.items);
  const controls = items.filter(({ kind }) => kind === "control").map(({ id }) => id);
  assert.equal(new Set(controls).size, controls.length);
  assert.ok(controls.length >= 10);
  assert.equal(model.items.get("scene.demo_film")?.deliberate, false);
  assert.equal(model.items.get("script.demo_garden")?.deliberate, true);
  // What can be chosen not to ask: not the scene that sets a lock.
  const free = candidates(model, "not_asked").map(({ id }) => id);
  assert.ok(free.includes("script.demo_garden"));
  assert.ok(!free.includes("scene.good_night"));
  assert.ok(controlsIn(model).some(({ id }) => id === "scene.good_night"));
  for (const item of candidates(model, "deliberate"))
    assert.ok(!ASKS.includes(item.entity.domain), item.id);
});

test("both languages have every word", () => {
  const { en, nl } = CONTROL_WORDS;
  assert.deepEqual(Object.keys(nl), Object.keys(en));
  for (const word of [...Object.values(en), ...Object.values(nl)])
    assert.ok(typeof word === "function" ? word("1", "2") : word);
});
