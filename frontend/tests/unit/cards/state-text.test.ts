// What the fallback card says for the state of an entity (contract 1.4 to 1.7, section 5): our words
// for the states that Home Assistant defines, moments and numbers in the language of the person,
// and unknown text made readable only when that cannot change its meaning.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  APPROVAL_WORDS,
  BY_ENGLISH_WORD,
  readable,
  stateText,
} from "../../../src/cards/base/state-text.ts";
import { buildHome } from "../../../src/data/model.ts";
import { STATE_WORDS, stateWordOf } from "../../../src/data/state-words.ts";
import type { Item } from "../../../src/data/types.ts";
import { en } from "../../../src/i18n/en.ts";
import {
  parseIsoDate,
  parseIsoInstant,
  parseIsoTime,
  parseWallClock,
} from "../../../src/i18n/format-moment.ts";
import { formatReported } from "../../../src/i18n/format-reported.ts";
import { nl } from "../../../src/i18n/nl.ts";
import { entity, snapshotOf } from "../data/support/snapshots.ts";

function say(id: string, state: string, attributes: Record<string, unknown> = {}, language = "en") {
  const e = entity(id, state, attributes);
  const item = buildHome(snapshotOf({ entities: [e] })).items.get(id) as Item;
  return stateText(item, language);
}

test("every word of the table exists in both languages, and none says safe", () => {
  for (const messages of [en, nl]) {
    for (const key of STATE_WORDS) assert.ok(messages.cards.states[key].trim() !== "", key);
    assert.deepEqual(Object.keys(messages.cards.states).sort(), [...STATE_WORDS].sort());
  }
});

// The facts are from core 2026.11.0 and 2026.12.3, `homeassistant/components/<domain>/strings.json`.
test("the states that Home Assistant defines per domain get our words, in English and Dutch", () => {
  const cases: [string, string, Record<string, unknown>, string, string][] = [
    ["valve.v", "open", {}, "Open", "Open"],
    ["valve.v", "closing", {}, "Closing", "Gaat dicht"],
    ["valve.v", "stopped", {}, "Stopped", "Gestopt"],
    ["siren.s", "on", {}, "On", "Aan"],
    ["person.p", "not_home", {}, "Away", "Weg"],
    ["person.p", "home", {}, "Home", "Thuis"],
    ["device_tracker.d", "not_home", {}, "Away", "Weg"],
    ["sun.sun", "below_horizon", {}, "Below the horizon", "Onder de horizon"],
    ["timer.t", "active", {}, "Active", "Actief"],
    ["script.s", "off", {}, "Off", "Uit"],
    ["automation.a", "on", {}, "On", "Aan"],
    ["update.u", "on", {}, "Update available", "Update beschikbaar"],
    ["update.u", "off", {}, "Up to date", "Bijgewerkt"],
    ["weather.w", "partlycloudy", {}, "Partly cloudy", "Half bewolkt"],
    ["weather.w", "snowy-rainy", {}, "Sleet", "Natte sneeuw"],
    ["water_heater.w", "heat_pump", {}, "Heat pump", "Warmtepomp"],
    ["lawn_mower.m", "mowing", {}, "Mowing", "Maait"],
    ["input_boolean.i", "on", {}, "On", "Aan"],
    ["schedule.s", "off", {}, "Off", "Uit"],
    ["group.g", "not_home", {}, "Away", "Weg"],
    ["group.g", "ok", {}, "No problem", "Geen probleem"],
    ["cover.c", "stopped", {}, "Stopped", "Gestopt"],
    ["binary_sensor.b", "on", { device_class: "running" }, "Running", "Loopt"],
    ["binary_sensor.b", "off", { device_class: "running" }, "Not running", "Loopt niet"],
    ["binary_sensor.b", "on", { device_class: "connectivity" }, "Connected", "Verbonden"],
    ["binary_sensor.b", "off", { device_class: "plug" }, "Unplugged", "Losgekoppeld"],
    ["binary_sensor.b", "on", { device_class: "moving" }, "Moving", "Beweegt"],
    ["binary_sensor.b", "off", { device_class: "tamper" }, "Clear", "Niets gemeld"],
    ["binary_sensor.b", "on", { device_class: "safety" }, "Hazard", "Gevaar"],
    ["binary_sensor.b", "off", { device_class: "safety" }, "No hazard", "Geen gevaar"],
    ["binary_sensor.b", "off", { device_class: "problem" }, "No problem", "Geen probleem"],
    ["binary_sensor.b", "on", { device_class: "update" }, "Update available", "Update beschikbaar"],
    ["binary_sensor.b", "on", { device_class: "lock" }, "Unlocked", "Ontgrendeld"],
  ];
  for (const [id, state, attributes, english, dutch] of cases) {
    assert.equal(say(id, state, attributes), english, `${id} ${state}`);
    assert.equal(say(id, state, attributes, "nl"), dutch, `${id} ${state} nl`);
  }
});

test("lookups are by data in Maps: a state or a class named like a prototype property finds nothing", () => {
  for (const key of ["__proto__", "constructor", "toString", "hasOwnProperty", "valueOf"]) {
    assert.equal(stateWordOf("valve", null, key), null, key);
    assert.equal(stateWordOf(key, null, "on"), null, key);
    assert.equal(
      stateWordOf("binary_sensor", key, "on"),
      "on",
      `${key} class is a class we do not know`,
    );
    assert.equal(stateWordOf("binary_sensor", key, key), null, key);
  }
  assert.equal(say("valve.v", "__proto__"), "__proto__");
  assert.equal(say("sensor.x", "constructor"), "Constructor");
});

test("a state that the domain does not define stays text, and is made readable only when it is snake case", () => {
  assert.equal(say("select.s", "not_running"), "Not running");
  assert.equal(say("select.s", "eco_plus"), "Eco plus");
  // Things that are not snake case stay exactly as they are.
  for (const text of [
    "Not_Running",
    "mode_2",
    "2_modes",
    "a__b",
    "_a",
    "a_",
    "not running",
    "A sentence here.",
    "abc-def",
    "été_ok",
    "not_home!",
  ]) {
    assert.equal(say("select.s", text), text, text);
  }
});

test("a snake case state that is one of our words is said in the language of the page", () => {
  assert.equal(say("sensor.backup_state", "idle"), "Idle");
  assert.equal(say("sensor.backup_state", "idle", {}, "nl"), "Rust");
  assert.equal(say("select.s", "paused", {}, "nl"), "Gepauzeerd");
  assert.equal(say("select.s", "not_idle", {}, "nl"), "Not idle", "only a whole word of ours");
});

test("a text of the device that reads like a word of ours that says closed, locked or fine keeps its own look", () => {
  for (const text of [
    "closed",
    "ok",
    "locked",
    "clear",
    "safe",
    "secure",
    "fine",
    "disarmed",
    "normal",
    "dry",
    "no_problem",
    "no_hazard",
    "up_to_date",
    "niets_gemeld",
  ]) {
    assert.equal(say("select.s", text), text, text);
    assert.equal(readable(text), null, text);
  }
  assert.equal(readable("dicht"), null, "a word of ours in the other language too");
  // A unit never changes that.
  assert.equal(say("sensor.q", "closed", { unit_of_measurement: "x" }), "closed x");
});

test("hostile text: very long, direction marks, markup, prototype names", () => {
  const long = "a".repeat(5000);
  assert.ok(Array.from(say("select.s", long)).length <= 41);
  assert.ok(!say("select.s", long).startsWith("A"), "too long to be made readable");
  const rtl = say("select.s", "clo\u202ese\u200bd");
  assert.ok(!/[\u202e\u200b]/.test(rtl), rtl);
  assert.equal(rtl, "closed", "cleaned, not made readable: the raw text was not snake case");
  assert.equal(say("select.s", "<b>bold</b>"), "<b>bold</b>");
  assert.equal(say("select.s", "<img src=x onerror=1>"), "<img src=x onerror=1>");
  assert.equal(say("select.s", "__proto__"), "__proto__");
  assert.equal(say("select.s", "\u202e\u200b"), "");
});

test("timestamps: complete ISO only, in the language of the person", () => {
  const iso = "2026-12-28T10:30:00+00:00";
  const en1 = say("sensor.t", iso, { device_class: "timestamp" });
  assert.match(en1, /Dec/);
  assert.match(en1, /2026/);
  assert.match(say("sensor.t", iso, { device_class: "timestamp" }, "nl"), /dec/);
  assert.notEqual(en1, iso);
  // Not a complete ISO moment: stays text.
  for (const text of [
    "2026-12-28",
    "2026-12-28 10:30:00",
    "28 Dec 2026",
    "2026-12-28T10:30:00",
    "2026-02-30T10:00:00+00:00",
    "2026-13-01T10:00:00Z",
    "2026-12-28T24:00:00Z",
    "2026-12-28T10:30:00+25:00",
    "+275760-09-13T00:00:00.000Z",
    "10:30",
    "Tomorrow!",
  ]) {
    const shown = say("sensor.t", text, { device_class: "timestamp" });
    assert.equal(shown, text, text);
  }
  assert.ok(
    say("sensor.t", "2026-12-28T10:30:00.123456Z", { device_class: "timestamp" }).includes("2026"),
  );
});

test("dates and times: date.*, date class, time, datetime, input_datetime in its three forms", () => {
  assert.match(say("date.d", "2026-12-28"), /Dec.*2026|2026/);
  assert.match(say("sensor.d", "2026-12-28", { device_class: "date" }), /28/);
  assert.equal(say("date.d", "2026-02-30"), "2026-02-30");
  assert.equal(say("date.d", "2026-12-28T10:00:00Z"), "2026-12-28T10:00:00Z");
  assert.match(say("time.t", "14:30:00"), /(14|02)[:.]30/);
  assert.equal(say("time.t", "25:30:00"), "25:30:00");
  assert.match(say("datetime.d", "2026-12-28T10:30:00+00:00"), /2026/);
  assert.match(
    say("input_datetime.i", "2026-12-28 07:30:00"),
    /07[:.]30/,
    "wall clock: no zone shifts it",
  );
  assert.match(say("input_datetime.i", "2026-12-28"), /2026/);
  assert.match(say("input_datetime.i", "07:30:00"), /07[:.]30/);
  assert.equal(say("input_datetime.i", "2026-02-30 07:30:00"), "2026-02-30 07:30:00");
  assert.equal(say("input_datetime.i", "soon"), "Soon");
});

test("a button, an input_button, a scene and an event say when they were last used", () => {
  const iso = "2026-12-28T10:30:00+00:00";
  for (const id of ["button.b", "input_button.b", "scene.s"]) {
    assert.match(say(id, iso), /^Last used .*2026/, id);
    assert.match(say(id, iso, {}, "nl"), /^Laatst gebruikt /, id);
  }
  assert.match(say("event.e", "2026-12-28T10:30:00.123+00:00"), /^Last event /);
  // Text that is not a moment is not claimed to be one.
  assert.equal(say("button.b", "2026-02-30T10:30:00+00:00"), "2026-02-30T10:30:00+00:00");
  assert.equal(say("scene.s", "yesterday"), "Yesterday");
});

test("strict parsers: only complete forms, real days, no Date.parse of free text", () => {
  assert.equal(parseIsoInstant("2026-12-28T10:30:00Z"), Date.UTC(2026, 11, 28, 10, 30, 0));
  assert.equal(parseIsoInstant("2026-12-28T10:30:00+01:00"), Date.UTC(2026, 11, 28, 9, 30, 0));
  assert.equal(parseIsoInstant("2026-12-28T10:30:00.057Z"), Date.UTC(2026, 11, 28, 10, 30, 0, 57));
  assert.equal(parseIsoInstant("2026-12-28T10:30:00.5Z"), Date.UTC(2026, 11, 28, 10, 30, 0, 500));
  assert.equal(parseIsoInstant("2028-02-29T00:00:00Z"), Date.UTC(2028, 1, 29));
  for (const bad of [
    "2026-02-30T00:00:00Z",
    "2027-02-29T00:00:00Z",
    "2026-00-10T00:00:00Z",
    "2026-12-28T10:30:60Z",
    "2026-12-28 10:30:00Z",
    "2026-12-28T10:30Z",
    "0099-01-01T00:00:00Z",
    "+275760-09-13T00:00:00.000Z",
    "275760-09-13T00:00:00Z",
    " 2026-12-28T10:30:00Z",
    "2026-12-28T10:30:00Z ",
    `2026-12-28T10:30:00Z${"0".repeat(100)}`,
    "",
    "x",
  ]) {
    assert.equal(parseIsoInstant(bad), null, bad);
  }
  assert.equal(parseIsoDate("2026-02-30"), null);
  assert.equal(parseIsoDate("2026-02-28"), Date.UTC(2026, 1, 28));
  assert.equal(parseIsoTime("23:59:59"), 86399);
  assert.equal(parseIsoTime("24:00:00"), null);
  assert.equal(parseWallClock("2026-12-28 07:30:00"), Date.UTC(2026, 11, 28, 7, 30));
  assert.equal(parseWallClock("2026-12-28T07:30:00"), null);
});

test("numbers of a sensor: the digits as reported, the separators of the language, and the unit", () => {
  assert.equal(say("sensor.p", "150", { unit_of_measurement: "W" }), "150 W");
  assert.equal(say("sensor.p", "21.50", { unit_of_measurement: "kWh" }), "21.50 kWh");
  assert.equal(say("sensor.p", "21.50", { unit_of_measurement: "kWh" }, "nl"), "21,50 kWh");
  assert.equal(say("sensor.p", "3.14159"), "3.14159");
  assert.equal(say("sensor.p", "1234.5", {}, "nl"), "1.234,5");
  assert.equal(say("sensor.p", "-0.50"), "-0.50");
  assert.equal(say("sensor.p", "0"), "0");
  assert.equal(say("number.n", "7", { unit_of_measurement: "%" }), "7 %");
  // Not a plain number, or too many digits to hold exactly: stays text.
  for (const text of [
    "1e5",
    "0x1F",
    "007",
    "1,5",
    ".5",
    "5.",
    "1234567890123456",
    "0.12345678901234567",
    "NaN",
    "Infinity",
    "12 34",
    "+",
  ]) {
    assert.equal(formatReported("en", text), null, text);
  }
  assert.equal(say("sensor.p", "007"), "007");
  assert.equal(say("sensor.p", "1234567890123456"), "1234567890123456");
});

test("unavailable and unknown are not this module's business: the base says 'Not reporting'", () => {
  // The fallback card is silent for anything that does not report, so stateText is not called for it.
  assert.equal(say("valve.v", "unavailable"), "Unavailable");
});

test("a reported zero has no minus sign", () => {
  assert.equal(formatReported("en", "-0"), "0");
  assert.equal(formatReported("nl", "-0.0"), "0,0");
  assert.equal(say("sensor.t", "-0", { unit_of_measurement: "%" }), "0 %");
  assert.equal(formatReported("en", "-0.5"), "-0.5", "a real minus stays");
});

test("the words that are written out in the code are the words of both languages", () => {
  for (const { cards } of [en, nl]) {
    const { common, motion, lock, battery, detector, alarm, states } = cards;
    const calm = [common.closed, common.clear, motion.clear, lock.states.locked, battery.notLow];
    const more = [detector.clear, ...Object.values(alarm.modes), states.closed, states.locked];
    const last = [states.clear, states.noProblem, states.noHazard, states.upToDate];
    for (const word of [...calm, ...more, ...last, states.normal, states.dry])
      assert.ok(APPROVAL_WORDS.has(word.toLowerCase()), word);
  }
  const english = Object.entries(en.cards.states).map(([key, word]) => [word.toLowerCase(), key]);
  assert.deepEqual([...BY_ENGLISH_WORD].sort(), english.sort());
});
