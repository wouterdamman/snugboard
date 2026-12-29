// The shared card (docs/contracts/1.4-1.7-cards.md, section 2) seen through the switch card:
// a face per state, and the notices that win over the card.
import assert from "node:assert/strict";
import { test } from "node:test";
import { SwitchCard } from "../../../src/cards/items/switch-card.ts";
import { en } from "../../../src/i18n/en.ts";
import { nl } from "../../../src/i18n/nl.ts";
import { entity, faceOf } from "./support/card.ts";

const sw = (state: string, attributes = {}) => entity("switch.plug", state, attributes);

test("switch: on is active, off is idle, and the word and the icon differ", () => {
  const on = faceOf(SwitchCard, sw("on"));
  const off = faceOf(SwitchCard, sw("off"));
  assert.deepEqual([on.tone, on.word, on.icon], ["active", "On", "toggle-on"]);
  assert.deepEqual([off.tone, off.word, off.icon], ["idle", "Off", "toggle-off"]);
});

test("switch: words in Dutch", () => {
  assert.equal(faceOf(SwitchCard, sw("on"), { language: "nl" }).word, nl.cards.common.on);
  assert.equal(faceOf(SwitchCard, sw("off"), { language: "nl" }).word, nl.cards.common.off);
});

test("a silent switch says 'Not reporting', never off", () => {
  for (const state of ["unavailable", "unknown"]) {
    const face = faceOf(SwitchCard, sw(state));
    assert.equal(face.word, en.notice.silent, state);
    assert.equal(face.tone, "idle");
    assert.equal(face.icon, "silent");
  }
  const none = entity("switch.plug", "on", {}, { noState: true });
  assert.equal(faceOf(SwitchCard, none).word, en.notice.silent);
});

test("a state that Home Assistant does not define for a switch is not drawn", () => {
  for (const state of ["ON", "1", "open", "", "<b>on</b>", "x".repeat(1000)]) {
    assert.equal(faceOf(SwitchCard, sw(state)).word, en.notice.silent, state);
  }
});

test("old data and no connection make the face quiet, and keep the last state readable", () => {
  const stale = faceOf(SwitchCard, sw("on"), { freshness: "stale" });
  assert.equal(stale.word, "On");
  assert.equal(stale.tone, "idle");
  const offline = faceOf(SwitchCard, sw("on"), { connection: "offline", freshness: "stale" });
  assert.equal(offline.tone, "idle");
});

test("a silent switch in old data still does not show the old state", () => {
  const face = faceOf(SwitchCard, sw("unavailable"), { freshness: "stale" });
  assert.equal(face.word, en.notice.silent);
});

test("loading shows the loading word and an item that is not there shows the empty one", () => {
  assert.equal(faceOf(SwitchCard, sw("on"), { freshness: "loading" }).word, en.notice.loading);
  const card = new SwitchCard();
  assert.equal(card.describe(undefined).word, en.notice.empty);
});

test("a hostile name is not part of the face", () => {
  const hostile = entity("switch.plug", "on", {}, { name: "<img src=x onerror=1> Locked" });
  const face = faceOf(SwitchCard, hostile);
  assert.equal(face.word, "On");
  assert.doesNotMatch(JSON.stringify(face), /img|Locked/);
});
