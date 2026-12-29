// The fallback card (contract 1.4 to 1.7, section 5): every kind that it gets, a silent device, a
// state with no state at all, hostile text and units, and a wrong type for every attribute it reads.
import assert from "node:assert/strict";
import { test } from "node:test";
import { ageText } from "../../../src/cards/base/age.ts";
import { KIND_ICONS } from "../../../src/cards/base/kind-icons.ts";
import { FallbackCard, stateText } from "../../../src/cards/items/fallback-card.ts";
import { modelOf } from "../../../src/data/cache.ts";
import { en } from "../../../src/i18n/en.ts";
import { nl } from "../../../src/i18n/nl.ts";
import { cardOf, entity, faceOf } from "./support/card.ts";

const valve = (state: string, attributes = {}) => entity("valve.garden", state, attributes);

test("the fallback gets the icon and our word of the kind, and the state as it is", () => {
  const cases: [string, string, string][] = [
    ["valve.garden", "Valve", "valve"],
    ["siren.hall", "Siren", "siren"],
    ["input_text.note", "Device", "other"],
    ["button.thing", "Device", "other"],
  ];
  for (const [id, word, icon] of cases) {
    const face = faceOf(FallbackCard, entity(id, "whatever"));
    assert.equal(face.word, word, id);
    assert.equal(face.icon, icon, id);
    // Changed: a text in snake case is made readable now ("whatever" becomes "Whatever").
    assert.equal(face.detail, "Whatever", id);
    assert.equal(face.tone, "idle", "it says nothing about good or bad");
  }
});

test("a measurement of kind other says Measurement, other things of that kind keep Device", () => {
  const sensor = entity("sensor.thing", "12.5", { unit_of_measurement: "zz" });
  assert.equal(faceOf(FallbackCard, sensor).word, "Measurement");
  assert.equal(faceOf(FallbackCard, sensor, { language: "nl" }).word, "Meting");
  assert.equal(faceOf(FallbackCard, entity("sensor.note", "text")).word, "Measurement");
  assert.equal(faceOf(FallbackCard, entity("input_text.note", "x")).word, "Device");
  assert.equal(faceOf(FallbackCard, entity("binary_sensor.thing", "on")).word, "Device");
  assert.equal(
    faceOf(
      FallbackCard,
      entity("sensor.t", "20", { device_class: "temperature", unit_of_measurement: "\u00b0C" }),
    ).word,
    "Temperature sensor",
  );
});

test("every kind that the table could give it has an icon and a word in both languages", () => {
  for (const kind of Object.keys(KIND_ICONS) as (keyof typeof KIND_ICONS)[]) {
    assert.ok(KIND_ICONS[kind], kind);
    assert.ok(en.kind[kind].length > 0, kind);
    assert.ok(nl.kind[kind].length > 0, kind);
  }
});

// Changed: the states that Home Assistant defines get our word (before: the raw `on`, `open`).
// A class that we do not know still gets on and off only, and no claim about what they mean.
test("on and off of a class that we do not know are On and Off, and nothing more", () => {
  assert.equal(faceOf(FallbackCard, entity("siren.hall", "on")).detail, "On");
  assert.equal(faceOf(FallbackCard, entity("valve.garden", "off")).detail, "Off");
  assert.equal(faceOf(FallbackCard, entity("valve.garden", "open")).detail, "Open");
  assert.equal(
    faceOf(FallbackCard, entity("binary_sensor.thing", "on", { device_class: "banana" })).detail,
    "On",
  );
  assert.equal(
    faceOf(FallbackCard, entity("binary_sensor.thing", "closed", { device_class: "banana" }))
      .detail,
    "closed",
    "a state that the class does not define stays the text of the device",
  );
});

test("unavailable, unknown and no state say 'Not reporting', and never an old state", () => {
  for (const state of ["unavailable", "unknown"]) {
    const face = faceOf(FallbackCard, valve(state));
    assert.equal(face.word, en.notice.silent, state);
    assert.equal(face.icon, "silent");
    assert.equal(face.detail, undefined);
  }
  const none = entity("valve.garden", "open", {}, { noState: true });
  assert.equal(faceOf(FallbackCard, none).word, en.notice.silent);
  assert.equal(faceOf(FallbackCard, valve("unknown"), { language: "nl" }).word, nl.notice.silent);
});

test("the unit follows the state, cleaned and short", () => {
  assert.equal(
    faceOf(FallbackCard, entity("sensor.power", "150", { unit_of_measurement: "W" })).detail,
    "150 W",
  );
  const loud = faceOf(
    FallbackCard,
    valve("5", { unit_of_measurement: `<img src=x onerror=1>\u202e\u200b${"u".repeat(50)}` }),
  ).detail as string;
  assert.ok(loud.startsWith("5 <img src=x"), "markup stays a text");
  assert.ok(!/[\u202e\u200b]/.test(loud));
  assert.ok(Array.from(loud).length <= 2 + 12 + 1, loud);
});

test("hostile state text is cleaned and cut, never cut inside a character", () => {
  assert.equal(
    stateText(
      modelOf(cardOf(FallbackCard, valve("a\n\t b")).home as never).items.get(
        "valve.garden",
      ) as never,
      "en",
    ),
    "a b",
  );
  const long = stateText(
    modelOf(cardOf(FallbackCard, valve("\u{1F600}".repeat(100))).home as never).items.get(
      "valve.garden",
    ) as never,
    "en",
  );
  assert.ok(!/\ud83d$/.test(long), "no lone surrogate");
  assert.ok(Array.from(long).length <= 41);
  assert.equal(faceOf(FallbackCard, valve("\u202e\u200b")).detail, "");
});

test("a wrong type for the unit or a strange state is not drawn", () => {
  for (const unit of [42, null, undefined, {}, [], true, Symbol.iterator]) {
    const face = faceOf(FallbackCard, valve("7", { unit_of_measurement: unit }));
    assert.equal(face.detail, "7", String(unit));
  }
  const odd = faceOf(FallbackCard, entity("valve.garden", 5 as unknown as string));
  assert.equal(odd.detail, "");
});

test("old data and no connection make the fallback quiet, like every card", () => {
  const stale = faceOf(FallbackCard, valve("open"), { freshness: "stale" });
  assert.equal(stale.tone, "idle");
  const offline = faceOf(FallbackCard, valve("open"), { connection: "offline" });
  assert.equal(offline.tone, "idle");
});

test("the fallback never has a control or a history button", () => {
  const card = cardOf(FallbackCard, valve("open")) as unknown as {
    controls: (item: unknown, usable: boolean) => unknown;
    hasHistory: (item: unknown) => boolean;
  };
  assert.equal(card.hasHistory({ kind: "temperature" }), false);
  assert.ok(
    String(card.controls({}, true)).length < 40,
    "nothing: the default control is `nothing`",
  );
});

// Hardening 1.10: a thing that has not been used yet has the state `unknown` as its normal state. It
// gets a calm word of our own; `unavailable` and everything of security still say "Not reporting".
test("a button, scene, event, tts or conversation that is unknown says Not used yet, in both languages", () => {
  for (const id of [
    "button.thing",
    "input_button.thing",
    "scene.evening",
    "event.press",
    "tts.speech",
    "stt.listener",
    "conversation.agent",
    "notify.phone",
  ]) {
    const face = faceOf(FallbackCard, entity(id, "unknown"));
    assert.equal(face.word, en.cards.common.notUsed, id);
    assert.equal(en.cards.common.notUsed, "Not used yet");
    assert.equal(
      faceOf(FallbackCard, entity(id, "unknown"), { language: "nl" }).word,
      "Nog niet gebruikt",
    );
    assert.equal(face.tone, "idle", id);
    assert.equal(face.detail, undefined, id);
  }
});

test("unavailable, no state and every other domain still say Not reporting", () => {
  for (const id of ["button.thing", "scene.evening", "tts.speech"]) {
    assert.equal(faceOf(FallbackCard, entity(id, "unavailable")).word, en.notice.silent, id);
    assert.equal(
      faceOf(FallbackCard, entity(id, "on", {}, { noState: true })).word,
      en.notice.silent,
      id,
    );
  }
  for (const [id, attributes] of [
    ["sensor.power", {}],
    ["sensor.temp", { device_class: "temperature", unit_of_measurement: "\u00b0C" }],
    ["binary_sensor.smoke", { device_class: "smoke" }],
    ["binary_sensor.thing", {}],
    ["lock.door", {}],
    ["cover.gate", {}],
    ["alarm_control_panel.house", {}],
    ["valve.garden", {}],
    ["light.lamp", {}],
  ] as const) {
    assert.equal(
      faceOf(FallbackCard, entity(id, "unknown", attributes)).word,
      en.notice.silent,
      id,
    );
  }
});

test("a thing that has not been used yet says nothing about how long it did not report", () => {
  const card = cardOf(FallbackCard, entity("button.thing", "unknown"));
  const item = card.currentItem();
  assert.ok(item);
  assert.equal(item.report, "unused");
  assert.equal(ageText(item, 1_800_000_000_000 + 86_400_000, "en"), null);
  assert.ok(ageText({ ...item, report: "silent" }, 1_800_000_000_000 + 86_400_000, "en") !== null);
});
