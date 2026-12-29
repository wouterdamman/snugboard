// The vacuum card: every state of the research table, and error is never idle.
import assert from "node:assert/strict";
import { test } from "node:test";
import { VacuumCard } from "../../../src/cards/items/vacuum-card.ts";
import { en } from "../../../src/i18n/en.ts";
import { nl } from "../../../src/i18n/nl.ts";
import { entity, faceOf } from "./support/card.ts";

const vac = (state: string, attributes: Record<string, unknown> = {}) =>
  entity("vacuum.robot", state, attributes);

test("every state has its own word, and error has the tone attention and its own icon", () => {
  const states = ["cleaning", "docked", "idle", "paused", "returning", "error"] as const;
  const words = new Set<string>();
  for (const state of states) {
    const face = faceOf(VacuumCard, vac(state));
    assert.equal(face.word, en.cards.vacuum.states[state], state);
    words.add(face.word);
  }
  assert.equal(words.size, states.length);
  const error = faceOf(VacuumCard, vac("error"));
  assert.equal(error.tone, "attention");
  assert.notEqual(error.icon, faceOf(VacuumCard, vac("idle")).icon);
  assert.equal(faceOf(VacuumCard, vac("cleaning")).tone, "active");
  for (const state of ["docked", "idle", "paused", "returning"]) {
    assert.equal(faceOf(VacuumCard, vac(state)).tone, "idle", state);
  }
});

test("the words are Dutch in Dutch", () => {
  assert.equal(
    faceOf(VacuumCard, vac("error"), { language: "nl" }).word,
    nl.cards.vacuum.states.error,
  );
});

test("error in old data is quiet, but still says Error", () => {
  const face = faceOf(VacuumCard, vac("error"), { freshness: "stale" });
  assert.equal(face.word, "Error");
  assert.equal(face.tone, "idle");
});

test("a silent vacuum says 'Not reporting', and a state we do not know is not drawn", () => {
  for (const state of [
    "unavailable",
    "unknown",
    "ERROR",
    "on",
    "off",
    "",
    "<b>error</b>",
    "__proto__",
  ]) {
    assert.equal(faceOf(VacuumCard, vac(state)).word, en.notice.silent, state);
  }
  assert.equal(
    faceOf(VacuumCard, entity("vacuum.robot", "docked", {}, { noState: true })).word,
    en.notice.silent,
  );
});

test("the battery is the detail only for a number from 0 to 100", () => {
  assert.equal(faceOf(VacuumCard, vac("docked", { battery_level: 80 })).detail, "Battery 80%");
  assert.equal(faceOf(VacuumCard, vac("docked", { battery_level: 0 })).detail, "Battery 0%");
  for (const bad of ["80", "", Number.NaN, Number.POSITIVE_INFINITY, null, {}, [], true, -1, 101]) {
    assert.equal(
      faceOf(VacuumCard, vac("docked", { battery_level: bad })).detail,
      undefined,
      String(bad),
    );
  }
});
