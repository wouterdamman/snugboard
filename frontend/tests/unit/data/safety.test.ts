// What the safety settings of the house do to the rules (docs/contracts/2.5b-safety.md, section 3).
import assert from "node:assert/strict";
import { test } from "node:test";
import { summariseRoom } from "../../../src/cards/room-state.ts";
import { buildHome } from "../../../src/data/model.ts";
import { counts, securitySummary, speaksOnTile } from "../../../src/data/security.ts";
import { leftOut } from "../../../src/data/security-page.ts";
import { mergeSettings, safetyOf } from "../../../src/data/settings.ts";
import type { HomeModel, Item } from "../../../src/data/types.ts";
import { withSettings } from "../../../src/edit/layers.ts";
import {
  assertDeliberate,
  createIntentLedger,
  type Listed,
  listedIn,
  requiresDeliberateAction,
} from "../../../src/home/deliberate.ts";
import type { Entity, HomeSnapshot, Safety } from "../../../src/home/types.ts";
import { area, entity, type SnapshotParts, snapshotOf } from "./support/snapshots.ts";

const homeWith = (
  safety: Safety | null | undefined,
  entities: Entity[],
  parts: SnapshotParts = {},
): HomeSnapshot => ({
  ...snapshotOf({ entities, ...parts }),
  settings: { ...mergeSettings(), safety },
});
const item = (model: HomeModel, id: string) => model.items.get(id) as Item;
const ids = (items: readonly Item[]) => items.map(({ id }) => id);

test("the answer of the integration is hostile: only what fits is taken", () => {
  const safety = safetyOf({
    deliberate: [" Switch.Gate ", 5, null, "switch.gate"],
    inside: "binary_sensor.x",
    expected: null,
    silent_after_hours: 48,
  });
  assert.deepEqual([...safety.deliberate], ["switch.gate"]);
  assert.equal(safety.inside.size + safety.notWatched.size + safety.expected.size, 0);
  assert.equal(safety.oldAfterHours, 48);
  for (const hours of [0, 169, -1, "48", Number.NaN, null, undefined, {}])
    assert.equal(safetyOf({ silent_after_hours: hours }).oldAfterHours, 24);
});

test("a listed switch asks first, also in a group, and until the list is read everything does", () => {
  const gate = entity("switch.gate", "off");
  const lamp = entity("light.lamp", "off");
  const group = entity("switch.all", "off", { entity_id: ["switch.gate"] });
  const all = new Map([gate, lamp, group].map((one) => [one.id, one]));
  const asks = (one: Entity, listed: Parameters<typeof requiresDeliberateAction>[2]) =>
    requiresDeliberateAction(one, (id) => all.get(id), listed);
  const list = safetyOf({ deliberate: ["switch.gate"] });
  assert.equal(asks(gate, undefined), false);
  assert.equal(asks(gate, list), true);
  assert.equal(asks(group, list), true);
  assert.equal(asks(lamp, list), false);
  assert.equal(asks(lamp, null), true);
  // A group with a listed switch that Home Assistant does not have now.
  all.delete("switch.gate");
  assert.equal(asks(group, list), true);
  assert.equal(listedIn(undefined), undefined);
  assert.equal(listedIn({ ...mergeSettings(), safety: null }), null);
});

test("the source refuses a listed switch without the question, whatever the card did", () => {
  const gate = entity("switch.gate", "off");
  const act = (listed: Listed) => () =>
    assertDeliberate({ entityId: "switch.gate", service: "turn_on" }, gate, () => undefined, {
      now: 0,
      freshness: "live",
      ledger: createIntentLedger(),
      listed,
    });
  assert.throws(act(safetyOf({ deliberate: ["switch.gate"] })), /confirmation missing/);
  assert.throws(act(null), /confirmation missing/);
  assert.doesNotThrow(act(safetyOf({})));
});

test("the lamp button of a tile leaves out a lamp that asks, and waits for the list", () => {
  const parts = { areas: [area("hall")] };
  const lamps = [
    entity("light.a", "on", {}, { areaId: "hall" }),
    entity("light.gate", "on", {}, { areaId: "hall" }),
  ];
  const lights = (safety: Safety | null) => {
    return summariseRoom(homeWith(safety, lamps, parts), "hall").lightIds;
  };
  assert.deepEqual(lights(safetyOf({ deliberate: ["light.gate"] })), ["light.a"]);
  assert.deepEqual(lights(null), []);
});

const door = entity("binary_sensor.pantry", "on", { device_class: "door" }, { areaId: "hall" });
const smoke = (value: string) =>
  entity("binary_sensor.smoke", value, { device_class: "smoke" }, { areaId: "hall" });

test("a door inside says nothing on the home, the tile and the page, and is counted as left out", () => {
  const model = buildHome(homeWith(safetyOf({ inside: ["binary_sensor.pantry"] }), [door]));
  assert.equal(counts(item(model, door.id)), false);
  assert.equal(speaksOnTile(item(model, door.id)), false);
  assert.deepEqual(ids(securitySummary(model).open), []);
  assert.equal(leftOut(model), 1);
  // Inside is about doors and windows: on another thing it does nothing.
  const wrong = buildHome(homeWith(safetyOf({ inside: ["binary_sensor.smoke"] }), [smoke("off")]));
  assert.equal(leftOut(wrong), 0);
});

test("smoke, gas, water and carbon monoxide off the page still raise their alarm", () => {
  for (const kind of ["smoke", "gas", "moisture", "carbon_monoxide", "heat"]) {
    const id = `binary_sensor.${kind}`;
    const safety = safetyOf({ not_watched: [id], inside: [id] });
    const say = (value: string) =>
      buildHome(homeWith(safety, [entity(id, value, { device_class: kind })]));
    assert.deepEqual(ids(securitySummary(say("on")).alarm), [id], kind);
    assert.equal(speaksOnTile(item(say("on"), id)), true, kind);
    assert.equal(leftOut(say("on")), 0, kind);
    assert.equal(leftOut(say("off")), 1, kind);
    assert.deepEqual(ids(securitySummary(say("unavailable")).silent), [], kind);
  }
});

test("a sensor that must be there and is gone does not report, also when it is off the page", () => {
  const safety = safetyOf({
    expected: ["binary_sensor.smoke", "binary_sensor.attic"],
    not_watched: ["binary_sensor.smoke"],
  });
  const model = buildHome(homeWith(safety, [smoke("unavailable")]));
  const summary = securitySummary(model);
  assert.equal(summary.state, "attention");
  assert.deepEqual(ids(summary.silent).sort(), ["binary_sensor.attic", "binary_sensor.smoke"]);
  // It reports again: then it is off the page, as somebody said.
  const back = buildHome(
    homeWith(safetyOf({ expected: [smoke("off").id], not_watched: [smoke("off").id] }), [
      smoke("off"),
    ]),
  );
  assert.deepEqual(ids(securitySummary(back).silent), []);
});

test("something that Home Assistant has no sensor for is not gone while the page still loads", () => {
  const safety = safetyOf({ expected: ["binary_sensor.attic"] });
  const loading = buildHome(homeWith(safety, [], { freshness: "loading" }));
  assert.equal(loading.items.size, 0);
  assert.equal(buildHome(homeWith(safety, [])).items.size, 1);
});

test("another list gives other items, and the same list keeps them", () => {
  const first = safetyOf({});
  const before = buildHome(homeWith(first, [door]));
  const same = buildHome(homeWith(first, [door]), before);
  assert.equal(item(same, door.id), item(before, door.id));
  const after = buildHome(homeWith(safetyOf({ inside: [door.id] }), [door]), before);
  assert.equal(item(after, door.id).watch, "less");
});

test("a preview of the other settings keeps the safety settings", () => {
  const safety = safetyOf({ deliberate: ["switch.gate"] });
  const shown = withSettings(homeWith(safety, []), mergeSettings());
  assert.equal(shown.settings?.safety, safety);
});
