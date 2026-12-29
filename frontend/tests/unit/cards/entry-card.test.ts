// The entry card (contract 1.4 to 1.7, section 4): a garage door, a gate, and a door or a window
// that is a cover. A face per state, and the silence rules.
import assert from "node:assert/strict";
import { test } from "node:test";
import { EntryCard } from "../../../src/cards/items/entry-card.ts";
import { en } from "../../../src/i18n/en.ts";
import { nl } from "../../../src/i18n/nl.ts";
import { entity, faceOf } from "./support/card.ts";

const cover = (deviceClass: string, state: string, attributes = {}) =>
  entity("cover.entry", state, { device_class: deviceClass, ...attributes });

test("entry: closed, opening, closing and open, for a garage door", () => {
  const faces = ["closed", "opening", "closing", "open"].map((state) =>
    faceOf(EntryCard, cover("garage", state)),
  );
  assert.deepEqual(
    faces.map((face) => [face.word, face.tone]),
    [
      ["Closed", "idle"],
      ["Opening", "active"],
      ["Closing", "active"],
      ["Open", "active"],
    ],
  );
  // the state is never the colour alone: the words differ
  assert.equal(new Set(faces.map((face) => face.word)).size, 4);
});

test("entry: every kind has its own icon", () => {
  const closed = Object.fromEntries(
    ["garage", "gate", "door", "window"].map((c) => [
      c,
      faceOf(EntryCard, cover(c, "closed")).icon,
    ]),
  );
  assert.deepEqual(closed, {
    garage: "garage",
    gate: "gate",
    door: "door-closed",
    window: "window",
  });
  assert.equal(faceOf(EntryCard, cover("door", "open")).icon, "door-open");
});

test("entry: a position between 1 and 99 is 'Partly open' with the number, otherwise just open", () => {
  const part = faceOf(EntryCard, cover("garage", "open", { current_position: 40 }));
  assert.deepEqual([part.word, part.detail], ["Partly open", "40%"]);
  for (const position of [0, 100, 150, -3, Number.NaN, "40", null, [], {}, true]) {
    const face = faceOf(EntryCard, cover("garage", "open", { current_position: position }));
    assert.equal(face.word, "Open", String(position));
    assert.equal(face.detail, undefined);
  }
  // a closed cover that reports a position still says closed
  assert.equal(
    faceOf(EntryCard, cover("garage", "closed", { current_position: 50 })).word,
    "Closed",
  );
});

test("entry: in Dutch", () => {
  assert.equal(
    faceOf(EntryCard, cover("gate", "closed"), { language: "nl" }).word,
    nl.cards.common.closed,
  );
  assert.equal(
    faceOf(EntryCard, cover("gate", "opening"), { language: "nl" }).word,
    nl.cards.common.opening,
  );
  assert.equal(
    faceOf(EntryCard, cover("gate", "open", { current_position: 5 }), { language: "nl" }).word,
    nl.cards.cover.partlyOpen,
  );
});

test("entry: silent is 'Not reporting' with the attention tone, never closed", () => {
  for (const state of ["unavailable", "unknown"]) {
    const face = faceOf(EntryCard, cover("garage", state));
    assert.equal(face.word, en.notice.silent, state);
    assert.equal(face.tone, "attention");
  }
  const none = faceOf(
    EntryCard,
    entity("cover.entry", "closed", { device_class: "gate" }, { noState: true }),
  );
  assert.equal(none.word, en.notice.silent);
});

test("entry: a state that Home Assistant does not define for a cover is not drawn", () => {
  for (const state of [
    "Closed",
    "locked",
    "on",
    "off",
    "",
    "<i>open</i>",
    "partly",
    "x".repeat(300),
  ]) {
    assert.equal(faceOf(EntryCard, cover("garage", state)).word, en.notice.silent, state);
  }
});

test("entry: an open garage door keeps its state and its accent on old data", () => {
  const face = faceOf(EntryCard, cover("garage", "open"), { freshness: "stale" });
  assert.deepEqual([face.word, face.tone], ["Open", "active"]);
});
