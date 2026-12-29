// One table from an item to its card (cards/card-for.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { type CardTag, cardTagFor, spanOf } from "../../../src/cards/card-for.ts";
import { ITEM_KINDS, kindOf } from "../../../src/data/kinds.ts";
import { entity } from "../data/support/snapshots.ts";

const tag = (id: string, attributes = {}) => {
  const e = entity(id, "on", attributes);
  return cardTagFor({ kind: kindOf(e), entity: e });
};

test("every kind has a card, and the table is only our own tags", () => {
  const tags = new Set<CardTag>();
  for (const kind of ITEM_KINDS) {
    const t = cardTagFor({ kind, entity: entity("sensor.a") });
    assert.match(t, /^snugboard-[a-z]+-card$/, kind);
    tags.add(t);
  }
  // The sample entity is a sensor, so the entry card (covers only) is not reached here.
  assert.equal(tags.size, 16);
});

test("a garage door, gate, door or window is operated when it is a cover, and shown when it is a sensor", () => {
  assert.equal(tag("cover.g", { device_class: "garage" }), "snugboard-entry-card");
  assert.equal(tag("cover.g", { device_class: "gate" }), "snugboard-entry-card");
  assert.equal(tag("cover.g", { device_class: "door" }), "snugboard-entry-card");
  assert.equal(tag("cover.g", { device_class: "window" }), "snugboard-entry-card");
  assert.equal(tag("binary_sensor.g", { device_class: "garage_door" }), "snugboard-contact-card");
  assert.equal(tag("binary_sensor.g", { device_class: "door" }), "snugboard-contact-card");
  assert.equal(tag("binary_sensor.g", { device_class: "window" }), "snugboard-contact-card");
});

test("the rest by kind; unknown things go to the fallback", () => {
  assert.equal(tag("light.a"), "snugboard-lamp-card");
  assert.equal(tag("light.a", { entity_id: ["light.b"] }), "snugboard-lamp-card");
  assert.equal(tag("switch.a"), "snugboard-switch-card");
  assert.equal(tag("cover.a", { device_class: "blind" }), "snugboard-cover-card");
  assert.equal(tag("cover.a"), "snugboard-fallback-card");
  assert.equal(tag("lock.a"), "snugboard-lock-card");
  assert.equal(tag("binary_sensor.a", { device_class: "smoke" }), "snugboard-detector-card");
  assert.equal(tag("valve.a"), "snugboard-fallback-card");
  assert.equal(tag("select.a"), "snugboard-fallback-card");
  assert.equal(tag("something.a"), "snugboard-fallback-card");
});

test("only the thermostat and the media player ask for two grid columns", () => {
  const wide = ITEM_KINDS.filter((kind) => spanOf({ kind }) === 2);
  assert.deepEqual([...wide].sort(), ["climate", "media"]);
});
