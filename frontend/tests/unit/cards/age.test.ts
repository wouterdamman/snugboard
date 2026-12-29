import assert from "node:assert/strict";
import { test } from "node:test";
import { isOld, OLD_AFTER_MS } from "../../../src/cards/base/age.ts";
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
