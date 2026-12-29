// The reading card: temperature and humidity. A number that cannot be true is "Not reporting".
import assert from "node:assert/strict";
import { test } from "node:test";
import { ReadingCard } from "../../../src/cards/items/reading-card.ts";
import { en } from "../../../src/i18n/en.ts";
import { entity, faceOf } from "./support/card.ts";

const temp = (state: string, unit: unknown = "\u00b0C") =>
  entity("sensor.room_t", state, { device_class: "temperature", unit_of_measurement: unit });
const hum = (state: string, unit: unknown = "%") =>
  entity("sensor.room_h", state, { device_class: "humidity", unit_of_measurement: unit });
const NBSP = "\u00a0";

test("temperature: the number and the unit, in the language of the page", () => {
  const face = faceOf(ReadingCard, temp("21.5"));
  assert.deepEqual([face.word, face.icon, face.tone], ["Temperature", "temperature", "idle"]);
  assert.equal(face.detail, `21.5${NBSP}\u00b0C`);
  assert.equal(faceOf(ReadingCard, temp("21.5"), { language: "nl" }).detail, `21,5${NBSP}\u00b0C`);
  assert.equal(faceOf(ReadingCard, temp("-4")).detail, `-4${NBSP}\u00b0C`);
  assert.equal(faceOf(ReadingCard, temp("21.4999")).detail, `21.5${NBSP}\u00b0C`);
  assert.equal(faceOf(ReadingCard, temp("68.2", "\u00b0F")).detail, `68.2${NBSP}\u00b0F`);
  assert.equal(faceOf(ReadingCard, temp("293.15", "K")).detail, `293.2${NBSP}K`);
});

test("humidity: the number and the percent sign", () => {
  const face = faceOf(ReadingCard, hum("45"));
  assert.deepEqual([face.word, face.icon], ["Humidity", "humidity"]);
  assert.equal(face.detail, `45${NBSP}%`);
  assert.equal(faceOf(ReadingCard, hum("0")).detail, `0${NBSP}%`);
  assert.equal(faceOf(ReadingCard, hum("100")).detail, `100${NBSP}%`);
});

test("a text that is not a plain decimal is 'Not reporting'", () => {
  const bad = [
    "",
    " ",
    "abc",
    "NaN",
    "Infinity",
    "1e3",
    "0x1F",
    "1,5",
    "21.5 C",
    "--5",
    "+",
    ".5",
    "5.",
    "<b>1</b>",
    "1".repeat(30),
    "\u0661\u0662",
  ];
  for (const state of bad) {
    for (const make of [temp, hum]) {
      const face = faceOf(ReadingCard, make(state));
      assert.equal(face.word, en.notice.silent, JSON.stringify(state));
      assert.equal(face.detail, undefined, JSON.stringify(state));
    }
  }
});

test("a number outside the limits of the kind is 'Not reporting'", () => {
  for (const state of ["-100.1", "400.1", "99999", "-99999"]) {
    assert.equal(faceOf(ReadingCard, temp(state)).word, en.notice.silent, state);
  }
  for (const state of ["-0.1", "100.1", "999"]) {
    assert.equal(faceOf(ReadingCard, hum(state)).word, en.notice.silent, state);
  }
  assert.equal(faceOf(ReadingCard, temp("-100")).word, "Temperature");
  assert.equal(faceOf(ReadingCard, temp("400")).word, "Temperature");
});

test("a silent sensor says 'Not reporting'", () => {
  for (const state of ["unavailable", "unknown"]) {
    assert.equal(faceOf(ReadingCard, temp(state)).word, en.notice.silent, state);
  }
  const none = entity("sensor.room_t", "21", { device_class: "temperature" }, { noState: true });
  assert.equal(faceOf(ReadingCard, none).word, en.notice.silent);
});

test("a unit of the wrong type is not a temperature sensor, and shows no number", () => {
  for (const unit of [5, null, ["\u00b0C"], {}, "C", "<b>"]) {
    const face = faceOf(ReadingCard, temp("21", unit));
    assert.equal(face.word, en.notice.silent, String(unit));
  }
});

test("old data keeps the number, quiet", () => {
  const face = faceOf(ReadingCard, temp("21.5"), { freshness: "stale" });
  assert.equal(face.word, "Temperature");
  assert.equal(face.tone, "idle");
});
