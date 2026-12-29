import assert from "node:assert/strict";
import { test } from "node:test";
import { nothing } from "lit";
import { ageRule, ageText, isOld, OLD_AFTER_MS, renderAge } from "../../../src/cards/base/age.ts";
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

const HOUR = 60 * 60 * 1000;
const age = (e: ReturnType<typeof entity>, now: number, language = "en") =>
  ageText(itemOf(e), now, language);
const shown = (e: ReturnType<typeof entity>, now: number) => age(e, now) !== null;

// Changed: the old rule showed it for every kind except the safety ones. Now only the kinds that a
// person asks about show it, so the page is quiet; the history pop-up gives it for the rest.
test("always: door, window, garage door and gate (sensor or cover), motion and lock", () => {
  const soon = NOW + HOUR;
  const always = [
    entity("binary_sensor.d", "off", { device_class: "door" }),
    entity("binary_sensor.w", "off", { device_class: "window" }),
    entity("binary_sensor.g", "off", { device_class: "garage_door" }),
    entity("cover.g", "closed", { device_class: "garage" }),
    entity("cover.gate", "closed", { device_class: "gate" }),
    entity("cover.d", "closed", { device_class: "door" }),
    entity("binary_sensor.m", "off", { device_class: "motion" }),
    entity("lock.l", "locked"),
  ];
  for (const e of always) assert.equal(shown(e, soon), true, e.id);
  assert.equal(age(always[0] as never, soon), "Last changed 1 hour ago");
});

test("only when older than a day: alarm panel, detectors, temperature and humidity", () => {
  const soon = NOW + HOUR;
  const later = NOW + 2 * OLD_AFTER_MS;
  const old = [
    entity("alarm_control_panel.a", "disarmed"),
    entity("binary_sensor.s", "off", { device_class: "smoke" }),
    entity("binary_sensor.c", "off", { device_class: "carbon_monoxide" }),
    entity("binary_sensor.g", "off", { device_class: "gas" }),
    entity("binary_sensor.h", "off", { device_class: "heat" }),
    entity("binary_sensor.l", "off", { device_class: "moisture" }),
    entity("sensor.t", "20.5", { device_class: "temperature", unit_of_measurement: "\u00b0C" }),
    entity("sensor.u", "50", { device_class: "humidity", unit_of_measurement: "%" }),
  ];
  for (const e of old) {
    assert.equal(shown(e, soon), false, `${e.id} is quiet at first`);
    assert.equal(shown(e, NOW + OLD_AFTER_MS), false, `${e.id}: exactly a day is not old`);
    assert.equal(shown(e, later), true, `${e.id} says it once old`);
  }
});

test("never on the card: lamp, group, switch, blinds, climate, media, camera, fan, vacuum, battery, valve, siren, other", () => {
  const later = NOW + 30 * OLD_AFTER_MS;
  const never = [
    entity("light.a", "on"),
    entity("light.g", "on", { entity_id: ["light.a"] }),
    entity("switch.s", "on"),
    entity("cover.b", "open", { device_class: "blind" }),
    entity("climate.c", "heat"),
    entity("media_player.m", "playing"),
    entity("camera.c", "idle"),
    entity("fan.f", "on"),
    entity("vacuum.v", "docked"),
    entity("sensor.b", "80", { device_class: "battery", unit_of_measurement: "%" }),
    entity("binary_sensor.b", "off", { device_class: "battery" }),
    entity("valve.v", "open"),
    entity("siren.s", "off"),
    entity("person.p", "home"),
  ];
  for (const e of never) {
    assert.equal(ageRule(itemOf(e)), "never", e.id);
    assert.equal(shown(e, later), false, e.id);
  }
});

test("a silent device always says how long, as a lower bound, in both languages, for every kind", () => {
  const ids = ["light.a", "lock.l", "binary_sensor.s", "valve.v", "person.p", "climate.c"];
  for (const id of ids) {
    for (const value of ["unavailable", "unknown"]) {
      const e = entity(id, value);
      assert.equal(age(e, NOW + 3 * HOUR), "No report for at least 3 hours", `${id} ${value}`);
      assert.equal(
        age(e, NOW + 3 * HOUR, "nl"),
        "Al minstens 3 uur geen melding",
        `${id} ${value}`,
      );
    }
  }
  assert.equal(
    age(entity("light.a", "unavailable"), NOW + 90 * 1000),
    "No report for at least 1 minute",
  );
  assert.equal(
    age(entity("light.a", "unavailable"), NOW + 49 * HOUR),
    "No report for at least 2 days",
  );
  assert.equal(
    age(entity("light.a", "unavailable"), NOW + 49 * HOUR, "nl"),
    "Al minstens 2 dagen geen melding",
  );
});

test("a silent device with no usable time says nothing: never an invented one", () => {
  assert.equal(age(entity("light.a", "unavailable"), NOW + 10 * 1000), null, "under a minute");
  assert.equal(age(entity("light.a", "unavailable"), NOW - HOUR), null, "a time in the future");
  // Changed: a time that is not a number used to say nothing. It is the same as an unknown time of
  // Home Assistant now, and that says when the device was last heard from, without a clock.
  assert.equal(
    age(entity("light.a", "unavailable"), Number.NaN),
    ageText(itemOf(entity("light.a", "unavailable")), null, "en"),
  );
  assert.equal(
    age(entity("light.a", "on", {}, { noState: true }), NOW + 5 * HOUR),
    null,
    "no state",
  );
  assert.equal(
    renderAge(itemOf(entity("light.a", "on", {}, { noState: true })), NOW + HOUR, "en"),
    nothing,
  );
});

test("the history pop-up gives it for every kind that has a history, whatever the rule", () => {
  const e = entity("switch.s", "on");
  assert.equal(ageText(itemOf(e), NOW + HOUR, "en", "always"), "Last changed 1 hour ago");
});

// Threat T15 and the clock of Home Assistant: without a known time there is no relative age and none
// is made up. The time of the change says itself.
test("without the time of Home Assistant: the moment itself, never 'ago'", () => {
  const door = entity("binary_sensor.d", "off", { device_class: "door" });
  const text = ageText(itemOf(door), null, "en") ?? "";
  assert.match(text, /^Last changed /);
  assert.doesNotMatch(text, /ago|now/);
  assert.match(text, /\d{2}:\d{2}/, "a time of the day");
  assert.match(ageText(itemOf(door), null, "nl") ?? "", /^Laatst veranderd /);
});

test("without the time of Home Assistant a quiet kind counts as old, so it is shown", () => {
  const temperature = entity("sensor.t", "20.5", {
    device_class: "temperature",
    unit_of_measurement: "\u00b0C",
  });
  assert.equal(ageText(itemOf(temperature), NOW + HOUR, "en"), null, "recent: quiet");
  assert.match(ageText(itemOf(temperature), null, "en") ?? "", /^Last changed /);
  assert.equal(isOld(itemOf(temperature), null), true);
  const lamp = entity("light.l", "on");
  assert.equal(
    ageText(itemOf(lamp), null, "en"),
    null,
    "a kind that never shows an age stays quiet",
  );
});

test("a device that does not report: since a moment, and never a span, when the clock is not known", () => {
  const silent = itemOf(entity("light.a", "unavailable"));
  assert.match(ageText(silent, null, "en") ?? "", /^No report since /);
  assert.match(ageText(silent, null, "nl") ?? "", /^Geen melding sinds /);
  assert.equal(ageText(silent, NOW + 3 * HOUR, "en"), "No report for at least 3 hours");
});

test("no state, no age, with or without a clock", () => {
  const none = itemOf(entity("binary_sensor.d", "off", {}, { noState: true }));
  assert.equal(ageText(none, null, "en"), null);
});

test("the age follows the time it is given and never the clock of the tablet", () => {
  const door = itemOf(entity("binary_sensor.d", "off", { device_class: "door" }));
  const was = Date.now;
  try {
    Date.now = () => NOW + 400 * 24 * HOUR; // a tablet that is far ahead
    assert.equal(ageText(door, NOW + HOUR, "en"), "Last changed 1 hour ago");
    Date.now = () => NOW - 400 * 24 * HOUR; // and one that is far behind
    assert.equal(ageText(door, NOW + HOUR, "en"), "Last changed 1 hour ago");
  } finally {
    Date.now = was;
  }
});

test("a change is never said to be in the future, also when the two clocks differ", () => {
  const door = entity("binary_sensor.d", "off", { device_class: "door" });
  const justNow = age(door, NOW);
  assert.equal(age(door, NOW - 1500), justNow);
  assert.equal(age(door, NOW - 33 * 60_000), justNow);
});

test("without the time of Home Assistant a moment says its year, in both languages", () => {
  const year = String(new Date(NOW).getFullYear());
  const door = itemOf(entity("binary_sensor.d", "off", { device_class: "door" }));
  const silent = itemOf(entity("light.a", "unavailable"));
  for (const language of ["en", "nl"]) {
    assert.match(ageText(door, null, language) ?? "", new RegExp(year), `${language} last changed`);
    assert.match(ageText(silent, null, language) ?? "", new RegExp(year), `${language} no report`);
  }
});
