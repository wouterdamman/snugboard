import assert from "node:assert/strict";
import { test } from "node:test";
import { nothing } from "lit";
import { isOld, OLD_AFTER_MS, renderAge } from "../../../src/cards/base/age.ts";
import { buildHome } from "../../../src/data/model.ts";
import type { Item } from "../../../src/data/types.ts";
import { entity, NOW, snapshotOf } from "../data/support/snapshots.ts";

const itemOf = (e: ReturnType<typeof entity>) =>
  buildHome(snapshotOf({ entities: [e] })).items.get(e.id) as Item;

test("old means more than a day, exactly a day is not old, no state is not old", () => {
  const door = itemOf(entity("binary_sensor.d", "off", { device_class: "door" }));
  assert.equal(isOld(door, NOW + OLD_AFTER_MS), false);
  assert.equal(isOld(door, NOW + OLD_AFTER_MS + 1), true);
  assert.equal(isOld(door, NOW - 5), false);
  const none = itemOf(entity("binary_sensor.d", "off", {}, { noState: true }));
  assert.equal(isOld(none, NOW + 10 * OLD_AFTER_MS), false);
});

test("a door, window, garage door and gate sensor shows its age always; a cover and a lock only when old", () => {
  const hour = NOW + 60 * 60 * 1000;
  const shown = (e: ReturnType<typeof entity>, now = hour) =>
    renderAge(itemOf(e), now, "en") !== nothing;
  for (const deviceClass of ["door", "window", "garage_door"]) {
    assert.equal(
      shown(entity("binary_sensor.d", "off", { device_class: deviceClass })),
      true,
      deviceClass,
    );
  }
  // The cover and the lock keep the rule of the safety kinds: only once old.
  assert.equal(shown(entity("lock.l", "locked")), false);
  assert.equal(shown(entity("cover.g", "closed", { device_class: "garage" })), false);
  assert.equal(shown(entity("lock.l", "locked"), NOW + 2 * OLD_AFTER_MS), true);
  // Other kinds always.
  assert.equal(shown(entity("binary_sensor.m", "off", { device_class: "motion" })), true);
  // A smoke detector says it only once old.
  assert.equal(shown(entity("binary_sensor.s", "off", { device_class: "smoke" })), false);
});
