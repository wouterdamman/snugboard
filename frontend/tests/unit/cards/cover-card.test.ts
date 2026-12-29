// The cover card: every state of Home Assistant for a cover, the position as reported (never
// turned around), and attributes of the wrong type.
import assert from "node:assert/strict";
import { test } from "node:test";
import { CoverCard } from "../../../src/cards/items/cover-card.ts";
import { en } from "../../../src/i18n/en.ts";
import { nl } from "../../../src/i18n/nl.ts";
import { entity, faceOf } from "./support/card.ts";

const blind = (state: string, attributes: Record<string, unknown> = {}) =>
  entity("cover.shade", state, { device_class: "blind", ...attributes });

test("cover: open, closed, opening and closing have their own word and icon", () => {
  const open = faceOf(CoverCard, blind("open", { current_position: 100 }));
  const closed = faceOf(CoverCard, blind("closed", { current_position: 0 }));
  const opening = faceOf(CoverCard, blind("opening"));
  const closing = faceOf(CoverCard, blind("closing"));
  assert.deepEqual([open.word, open.tone, open.icon], ["Open", "active", "blinds"]);
  assert.deepEqual([closed.word, closed.tone, closed.icon], ["Closed", "idle", "blinds-closed"]);
  assert.deepEqual([opening.word, opening.tone], ["Opening", "active"]);
  assert.deepEqual([closing.word, closing.tone], ["Closing", "active"]);
});

test("cover: 'Partly open' with the percentage when the position is 1 to 99", () => {
  for (const position of [1, 60, 99]) {
    const face = faceOf(CoverCard, blind("open", { current_position: position }));
    assert.equal(face.word, en.cards.cover.partlyOpen);
    assert.equal(face.detail, `${position}%`);
  }
  for (const position of [0, 100]) {
    const face = faceOf(CoverCard, blind("open", { current_position: position }));
    assert.equal(face.word, "Open", String(position));
    assert.equal(face.detail, undefined);
  }
});

test("cover: the position is not turned around, and a moving cover shows where it is", () => {
  const face = faceOf(CoverCard, blind("closing", { current_position: 30 }));
  assert.equal(face.detail, "30%");
  assert.equal(faceOf(CoverCard, blind("opening")).detail, undefined);
});

test("cover: the words in Dutch", () => {
  const face = faceOf(CoverCard, blind("open", { current_position: 60 }), { language: "nl" });
  assert.equal(face.word, nl.cards.cover.partlyOpen);
  assert.equal(faceOf(CoverCard, blind("closed"), { language: "nl" }).word, nl.cards.common.closed);
});

test("cover: a silent cover says 'Not reporting', never closed", () => {
  for (const state of ["unavailable", "unknown"]) {
    const face = faceOf(CoverCard, blind(state, { current_position: 0 }));
    assert.equal(face.word, en.notice.silent, state);
    assert.equal(face.detail, undefined);
  }
  assert.equal(
    faceOf(CoverCard, entity("cover.shade", "open", {}, { noState: true })).word,
    en.notice.silent,
  );
});

test("cover: a state that Home Assistant does not define for a cover is not drawn", () => {
  for (const state of ["OPEN", "on", "stopped", "", "<b>open</b>", "x".repeat(1000)]) {
    assert.equal(faceOf(CoverCard, blind(state)).word, en.notice.silent, state);
  }
});

test("cover: a position of the wrong type or out of range is ignored", () => {
  for (const position of [
    "50",
    null,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    -1,
    101,
    {},
    [50],
    true,
  ]) {
    const face = faceOf(CoverCard, blind("open", { current_position: position }));
    assert.equal(face.word, "Open", String(position));
    assert.equal(face.detail, undefined, String(position));
  }
});

test("cover: old data keeps the state, quiet", () => {
  const face = faceOf(CoverCard, blind("open", { current_position: 60 }), { freshness: "stale" });
  assert.deepEqual([face.word, face.tone], [en.cards.cover.partlyOpen, "idle"]);
});
