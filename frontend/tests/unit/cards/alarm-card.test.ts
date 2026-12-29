// The alarm panel card (contract 1.4 to 1.7, section 4; research 1.1, "Alarm panel"): a face per
// state, what is never drawn as armed, and when it asks for a code.
import assert from "node:assert/strict";
import { test } from "node:test";
import { AlarmCard, alarmCodeKind } from "../../../src/cards/items/alarm-card.ts";
import type { Item } from "../../../src/data/types.ts";
import { en } from "../../../src/i18n/en.ts";
import { nl } from "../../../src/i18n/nl.ts";
import { cardOf, entity, faceOf } from "./support/card.ts";

const panel = (state: string, attributes = {}) =>
  entity("alarm_control_panel.home", state, attributes);

const ARMED = [
  "armed_home",
  "armed_away",
  "armed_night",
  "armed_vacation",
  "armed_custom_bypass",
] as const;
const ON_ITS_WAY = ["pending", "arming", "disarming"] as const;

test("alarm: every state of Home Assistant has its own word", () => {
  const states = ["disarmed", ...ARMED, ...ON_ITS_WAY, "triggered"] as const;
  const words = states.map((state) => faceOf(AlarmCard, panel(state)).word);
  assert.deepEqual(
    words,
    states.map((state) => en.cards.alarm.modes[state]),
  );
  assert.equal(new Set(words).size, states.length, "no two states share a word");
});

test("alarm: arming, pending and disarming are never drawn as armed", () => {
  const armed = new Set(ARMED.map((state) => faceOf(AlarmCard, panel(state))).map((f) => f.icon));
  assert.deepEqual([...armed], ["shield-armed"]);
  for (const state of ON_ITS_WAY) {
    const face = faceOf(AlarmCard, panel(state));
    assert.notEqual(face.icon, "shield-armed", state);
    assert.equal(face.tone, "attention", state);
    assert.doesNotMatch(face.word, /^armed|^aan,/i, state);
  }
  assert.equal(faceOf(AlarmCard, panel("disarmed")).icon, "shield");
});

test("alarm: an armed panel is calm, with no outline of attention, and keeps its icon and word", () => {
  for (const state of ARMED) {
    const face = faceOf(AlarmCard, panel(state));
    assert.equal(face.tone, "idle", state);
    assert.equal(face.calm, true, state);
    assert.equal(face.icon, "shield-armed", state);
    assert.equal(face.word, en.cards.alarm.modes[state], state);
  }
});

test("alarm: triggered is an alarm tone with its own icon and word", () => {
  const face = faceOf(AlarmCard, panel("triggered"));
  assert.deepEqual([face.tone, face.icon, face.word], ["alarm", "alarm", "Triggered"]);
});

test("alarm: an unknown state is 'Not reporting', never disarmed", () => {
  for (const state of ["unavailable", "unknown"]) {
    const face = faceOf(AlarmCard, panel(state));
    assert.equal(face.word, en.notice.silent, state);
    assert.equal(face.tone, "attention");
    assert.notEqual(face.word, en.cards.alarm.modes.disarmed);
  }
  const none = faceOf(
    AlarmCard,
    entity("alarm_control_panel.home", "disarmed", {}, { noState: true }),
  );
  assert.equal(none.word, en.notice.silent);
  for (const state of [
    "DISARMED",
    "off",
    "on",
    "armed",
    "disarm",
    "",
    "<b>disarmed</b>",
    "x".repeat(400),
  ]) {
    assert.equal(faceOf(AlarmCard, panel(state)).word, en.notice.silent, state);
  }
});

test("alarm: in Dutch", () => {
  for (const state of ["disarmed", "armed_away", "arming", "triggered"] as const) {
    assert.equal(
      faceOf(AlarmCard, panel(state), { language: "nl" }).word,
      nl.cards.alarm.modes[state],
    );
  }
});

test("alarm: a triggered panel keeps its word and its tone on old data", () => {
  const face = faceOf(AlarmCard, panel("triggered"), { freshness: "stale" });
  assert.deepEqual([face.word, face.tone], ["Triggered", "alarm"]);
});

const item = (attributes: Record<string, unknown>) =>
  cardOf(AlarmCard, panel("disarmed", attributes)).currentItem() as Item;
const ask = (attributes: Record<string, unknown>, service: string) => {
  const card = cardOf(AlarmCard, panel("disarmed", attributes)) as unknown as {
    codeFor(item: Item, service: string): string | undefined;
    currentItem(): Item;
  };
  return card.codeFor(card.currentItem(), service);
};

test("alarm: the kind of code is the code_format, when it is one of the two", () => {
  assert.equal(alarmCodeKind(item({ code_format: "number" })), "number");
  assert.equal(alarmCodeKind(item({ code_format: "text" })), "text");
  for (const bad of [undefined, null, "", "Number", "pin", "^\\d+$", 4, true, [], ["number"], {}]) {
    assert.equal(alarmCodeKind(item({ code_format: bad })), undefined, JSON.stringify(bad));
  }
});

test("alarm: disarming asks for a code, arming only when the panel needs one to arm", () => {
  const required = { code_format: "number", code_arm_required: true };
  const free = { code_format: "number", code_arm_required: false };
  assert.equal(ask(required, "alarm_disarm"), "number");
  assert.equal(ask(required, "alarm_arm_away"), "number");
  assert.equal(ask(free, "alarm_disarm"), "number");
  assert.equal(ask(free, "alarm_arm_away"), undefined);
  // not told: Home Assistant's own default is that a code is needed to arm
  assert.equal(ask({ code_format: "text" }, "alarm_arm_home"), "text");
  // a value of the wrong type for code_arm_required is not "false"
  for (const bad of ["false", 0, null, []]) {
    assert.equal(ask({ code_format: "text", code_arm_required: bad }, "alarm_arm_night"), "text");
  }
  // no code format, no field
  assert.equal(ask({ code_arm_required: true }, "alarm_disarm"), undefined);
  assert.equal(ask({ code_format: null }, "alarm_disarm"), undefined);
});

test("alarm: no word claims that something is safe or secure", () => {
  for (const messages of [en, nl]) {
    const words = [
      ...Object.values(messages.cards.alarm.modes),
      messages.cards.alarm.armHome,
      messages.cards.alarm.armAway,
      messages.cards.alarm.armNight,
      messages.cards.alarm.armVacation,
      messages.cards.alarm.armCustom,
      messages.cards.alarm.disarm,
      messages.cards.common.sent,
    ];
    for (const word of words) {
      assert.doesNotMatch(word, /secur|safe|protect|veilig|beveilig|beschermd/i, word);
    }
  }
});
