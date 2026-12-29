// The fan card: on and off, the speed in the detail, and what is read from attributes.
import assert from "node:assert/strict";
import { test } from "node:test";
import { FanCard, speedOf } from "../../../src/cards/items/fan-card.ts";
import { modelOf } from "../../../src/data/cache.ts";
import type { Item } from "../../../src/data/types.ts";
import { en } from "../../../src/i18n/en.ts";
import { nl } from "../../../src/i18n/nl.ts";
import { snapshotOf } from "../data/support/snapshots.ts";
import { entity, faceOf } from "./support/card.ts";

const fan = (state: string, attributes: Record<string, unknown> = {}) =>
  entity("fan.vent", state, attributes);

function itemOf(state: string, attributes: Record<string, unknown> = {}): Item {
  const home = snapshotOf({ entities: [fan(state, attributes)], freshness: "live" });
  const item = modelOf(home).items.get("fan.vent");
  if (item === undefined) throw new Error("no item");
  return item;
}

test("on is active with the speed, off is idle, and the word differs", () => {
  const on = faceOf(FanCard, fan("on", { percentage: 60 }));
  const off = faceOf(FanCard, fan("off", { percentage: 60 }));
  assert.deepEqual([on.word, on.tone, on.detail], ["On", "active", "60%"]);
  assert.deepEqual([off.word, off.tone, off.detail], ["Off", "idle", undefined]);
});

test("the words are Dutch in Dutch", () => {
  assert.equal(faceOf(FanCard, fan("on"), { language: "nl" }).word, nl.cards.common.on);
});

test("a silent fan says 'Not reporting', never off", () => {
  for (const state of ["unavailable", "unknown", "ON", "1", "", "<b>on</b>"]) {
    assert.equal(faceOf(FanCard, fan(state, { percentage: 50 })).word, en.notice.silent, state);
  }
  assert.equal(
    faceOf(FanCard, entity("fan.vent", "on", {}, { noState: true })).word,
    en.notice.silent,
  );
});

test("the speed is a whole number from 0 to 100, for every wrong type", () => {
  assert.equal(speedOf(itemOf("on", { percentage: 0 })), 0);
  assert.equal(speedOf(itemOf("on", { percentage: 100 })), 100);
  for (const bad of [
    "60",
    "",
    Number.NaN,
    Number.POSITIVE_INFINITY,
    null,
    {},
    [],
    true,
    33.3,
    -1,
    101,
  ]) {
    assert.equal(speedOf(itemOf("on", { percentage: bad })), null, String(bad));
    assert.equal(faceOf(FanCard, fan("on", { percentage: bad })).detail, undefined, String(bad));
  }
});

test("old data keeps the state and drops the accent", () => {
  const face = faceOf(FanCard, fan("on"), { freshness: "stale" });
  assert.deepEqual([face.word, face.tone], ["On", "idle"]);
});
