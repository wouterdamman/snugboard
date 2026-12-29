// The contact card: a door, window or garage door that is a binary sensor. Open asks for attention;
// a sensor that says nothing is never closed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { ContactCard } from "../../../src/cards/items/contact-card.ts";
import { en } from "../../../src/i18n/en.ts";
import { nl } from "../../../src/i18n/nl.ts";
import { entity, faceOf } from "./support/card.ts";

const sensor = (deviceClass: string, state: string, id = "binary_sensor.x") =>
  entity(id, state, { device_class: deviceClass });

test("door: open is attention with the open door, closed is idle with the closed door", () => {
  const open = faceOf(ContactCard, sensor("door", "on"));
  const closed = faceOf(ContactCard, sensor("door", "off"));
  assert.deepEqual([open.word, open.tone, open.icon], ["Open", "attention", "door-open"]);
  assert.deepEqual([closed.word, closed.tone, closed.icon], ["Closed", "idle", "door-closed"]);
});

test("window and garage door sensors have their own icon", () => {
  assert.equal(faceOf(ContactCard, sensor("window", "on")).icon, "window");
  assert.equal(faceOf(ContactCard, sensor("window", "off")).icon, "window");
  assert.equal(faceOf(ContactCard, sensor("garage_door", "on")).icon, "garage");
  assert.equal(faceOf(ContactCard, sensor("opening", "on")).icon, "door-open");
});

test("the words in Dutch", () => {
  assert.equal(
    faceOf(ContactCard, sensor("door", "on"), { language: "nl" }).word,
    nl.cards.common.open,
  );
  assert.equal(
    faceOf(ContactCard, sensor("door", "off"), { language: "nl" }).word,
    nl.cards.common.closed,
  );
});

test("a silent sensor is never closed, and is a thing to look at", () => {
  for (const state of ["unavailable", "unknown"]) {
    const face = faceOf(ContactCard, sensor("door", state));
    assert.equal(face.word, en.notice.silent, state);
    assert.equal(face.tone, "attention", state);
    assert.equal(face.icon, "silent");
  }
  const none = entity("binary_sensor.x", "off", { device_class: "door" }, { noState: true });
  assert.equal(faceOf(ContactCard, none).word, en.notice.silent);
});

test("a state that Home Assistant does not define for a binary sensor is not drawn", () => {
  for (const state of ["open", "closed", "ON", "1", "", "<b>on</b>", "x".repeat(1000)]) {
    assert.equal(faceOf(ContactCard, sensor("door", state)).word, en.notice.silent, state);
  }
});

test("a sensor without a class is not a door: on and off claim nothing here", () => {
  // The kind is 'other', and a class that is wrong or of the wrong type changes nothing here.
  for (const deviceClass of [5, null, ["door"], {}]) {
    const face = faceOf(
      ContactCard,
      entity("binary_sensor.x", "off", { device_class: deviceClass }),
    );
    assert.equal(face.word, en.notice.silent, String(deviceClass));
  }
});

test("old data keeps an open door open and loud", () => {
  const face = faceOf(ContactCard, sensor("door", "on"), { freshness: "stale" });
  assert.deepEqual([face.word, face.tone], ["Open", "attention"]);
});
