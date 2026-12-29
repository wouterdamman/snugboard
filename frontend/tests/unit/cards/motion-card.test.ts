// The motion card: detected or clear, and never "clear" for a sensor that says nothing.
import assert from "node:assert/strict";
import { test } from "node:test";
import { MotionCard } from "../../../src/cards/items/motion-card.ts";
import { en } from "../../../src/i18n/en.ts";
import { nl } from "../../../src/i18n/nl.ts";
import { entity, faceOf } from "./support/card.ts";

const sensor = (state: string, deviceClass = "motion") =>
  entity("binary_sensor.hall", state, { device_class: deviceClass });

test("motion: detected is active, clear is idle, the word differs", () => {
  const on = faceOf(MotionCard, sensor("on"));
  const off = faceOf(MotionCard, sensor("off"));
  assert.deepEqual([on.word, on.tone, on.icon], ["Motion", "active", "motion"]);
  assert.deepEqual([off.word, off.tone], ["No motion", "idle"]);
});

test("occupancy and presence are the same card", () => {
  for (const deviceClass of ["occupancy", "presence"]) {
    assert.equal(faceOf(MotionCard, sensor("on", deviceClass)).word, "Motion", deviceClass);
  }
});

test("the words in Dutch", () => {
  assert.equal(faceOf(MotionCard, sensor("on"), { language: "nl" }).word, nl.cards.motion.detected);
  assert.equal(faceOf(MotionCard, sensor("off"), { language: "nl" }).word, nl.cards.motion.clear);
});

test("a silent sensor says 'Not reporting', never 'No motion'", () => {
  for (const state of ["unavailable", "unknown"]) {
    assert.equal(faceOf(MotionCard, sensor(state)).word, en.notice.silent, state);
  }
  const none = entity("binary_sensor.hall", "off", { device_class: "motion" }, { noState: true });
  assert.equal(faceOf(MotionCard, none).word, en.notice.silent);
});

test("a state that Home Assistant does not define for a binary sensor is not drawn", () => {
  for (const state of ["detected", "clear", "ON", "1", "", "<b>on</b>", "x".repeat(1000)]) {
    assert.equal(faceOf(MotionCard, sensor(state)).word, en.notice.silent, state);
  }
});

test("a class of the wrong type does not make a motion sensor", () => {
  for (const deviceClass of [5, null, ["motion"], {}]) {
    assert.equal(
      faceOf(MotionCard, entity("binary_sensor.hall", "on", { device_class: deviceClass })).word,
      en.notice.silent,
      String(deviceClass),
    );
  }
});

test("old data keeps the word of a motion that was seen, but is not lit", () => {
  const face = faceOf(MotionCard, sensor("on"), { freshness: "stale" });
  assert.deepEqual([face.word, face.tone], ["Motion", "idle"]);
});
