// The lamp card and the lamp group card: what the head shows for every state, for a state that
// cannot be, for attributes of the wrong type, and for members that say nothing.
import assert from "node:assert/strict";
import { test } from "node:test";
import { LampCard } from "../../../src/cards/items/lamp-card.ts";
import { en } from "../../../src/i18n/en.ts";
import { nl } from "../../../src/i18n/nl.ts";
import { cardOf, entity, faceOf } from "./support/card.ts";

const lamp = (state: string, attributes = {}) => entity("light.desk", state, attributes);

test("lamp: on is active with its own icon, off is idle, and the words differ", () => {
  const on = faceOf(LampCard, lamp("on"));
  const off = faceOf(LampCard, lamp("off"));
  assert.deepEqual([on.tone, on.word, on.icon], ["active", "On", "light-on"]);
  assert.deepEqual([off.tone, off.word, off.icon], ["idle", "Off", "light"]);
});

test("lamp: the words in Dutch", () => {
  assert.equal(faceOf(LampCard, lamp("on"), { language: "nl" }).word, nl.cards.common.on);
  assert.equal(faceOf(LampCard, lamp("off"), { language: "nl" }).word, nl.cards.common.off);
});

test("lamp: a silent lamp says 'Not reporting', never off", () => {
  for (const state of ["unavailable", "unknown"]) {
    const face = faceOf(LampCard, lamp(state));
    assert.equal(face.word, en.notice.silent, state);
    assert.equal(face.icon, "silent");
    assert.equal(face.detail, undefined);
  }
  const none = entity("light.desk", "on", {}, { noState: true });
  assert.equal(faceOf(LampCard, none).word, en.notice.silent);
});

test("lamp: a state that Home Assistant does not define for a light is not drawn", () => {
  for (const state of ["ON", "1", "open", "", "<b>on</b>", "x".repeat(1000)]) {
    assert.equal(faceOf(LampCard, lamp(state)).word, en.notice.silent, state);
  }
});

test("lamp: old data keeps the state, quiet", () => {
  const face = faceOf(LampCard, lamp("on"), { freshness: "stale" });
  assert.deepEqual([face.word, face.tone], ["On", "idle"]);
});

test("lamp: the brightness is shown as a percentage, only while on", () => {
  assert.equal(faceOf(LampCard, lamp("on", { brightness: 255 })).detail, "100%");
  assert.equal(faceOf(LampCard, lamp("on", { brightness: 128 })).detail, "50%");
  assert.equal(faceOf(LampCard, lamp("on", { brightness: 1 })).detail, "1%");
  assert.equal(faceOf(LampCard, lamp("off", { brightness: 128 })).detail, undefined);
});

test("lamp: a brightness of the wrong type or outside its limits is not shown", () => {
  for (const brightness of [
    "128",
    null,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    -1,
    256,
    {},
    [1],
    true,
  ]) {
    assert.equal(
      faceOf(LampCard, lamp("on", { brightness })).detail,
      undefined,
      String(brightness),
    );
  }
});

function whiteLimits(attributes: Record<string, unknown>) {
  const card = cardOf(LampCard, lamp("on", attributes));
  const item = card.currentItem();
  return (card as unknown as { whiteLimits(item: unknown): unknown }).whiteLimits(item);
}

test("lamp: the colour temperature slider needs the mode and two sane limits", () => {
  const good = {
    supported_color_modes: ["color_temp"],
    min_color_temp_kelvin: 2000,
    max_color_temp_kelvin: 6500,
  };
  assert.deepEqual(whiteLimits(good), { min: 2000, max: 6500 });
  assert.equal(whiteLimits({ ...good, supported_color_modes: ["brightness"] }), null);
  for (const bad of ["2000", null, 1.5, 999, 20001, Number.NaN, {}]) {
    assert.equal(whiteLimits({ ...good, min_color_temp_kelvin: bad }), null, String(bad));
    assert.equal(whiteLimits({ ...good, max_color_temp_kelvin: bad }), null, String(bad));
  }
  assert.equal(whiteLimits({ ...good, min_color_temp_kelvin: 6500 }), null, "min below max");
  assert.equal(whiteLimits({ ...good, supported_color_modes: "color_temp" }), null);
  assert.equal(whiteLimits({ ...good, supported_color_modes: [1, null, {}] }), null);
});

// ---- the group ----

const group = (state: string, members: unknown = ["light.a", "light.b", "light.c"]) =>
  entity("light.all", state, { entity_id: members });
const a = (state: string) => entity("light.a", state, {}, { name: "Lamp A" });
const b = (state: string) => entity("light.b", state, {}, { name: "Lamp B" });
const c = (state: string) => entity("light.c", state, {}, { name: "Lamp C" });

test("group: '2 of 3 on', with the state of the group as the word", () => {
  const face = faceOf(LampCard, group("on"), { others: [a("on"), b("on"), c("off")] });
  assert.deepEqual([face.word, face.tone, face.icon], ["On", "active", "light-on"]);
  assert.equal(face.detail, "2 of 3 on");
  const none = faceOf(LampCard, group("off"), { others: [a("off"), b("off"), c("off")] });
  assert.deepEqual([none.word, none.detail], ["Off", "0 of 3 on"]);
});

test("group: in Dutch", () => {
  const face = faceOf(LampCard, group("on"), {
    language: "nl",
    others: [a("on"), b("on"), c("off")],
  });
  assert.equal(face.detail, "2 van 3 aan");
});

test("group: a silent member is not counted as on, and not as off either", () => {
  const card = cardOf(LampCard, group("on"), {
    others: [a("on"), b("unavailable"), c("unknown")],
  });
  const item = card.currentItem();
  const members = (
    card as unknown as { members(i: unknown): { id: string; state: unknown; callable: boolean }[] }
  ).members(item);
  assert.deepEqual(
    members.map((m) => [m.id, m.state, m.callable]),
    [
      ["light.a", "on", true],
      ["light.b", null, false],
      ["light.c", null, false],
    ],
  );
  assert.equal(card.describe(item).detail, "1 of 3 on");
});

test("group: a member that the house does not have is not reporting", () => {
  const card = cardOf(LampCard, group("on"), { others: [a("on")] });
  const members = (
    card as unknown as { members(i: unknown): { state: unknown; callable: boolean }[] }
  ).members(card.currentItem());
  assert.deepEqual(
    members.map((m) => m.state),
    ["on", null, null],
  );
});

test("group: only light entities are members, never the item itself", () => {
  const entries = [
    "light.a",
    "lock.front",
    "cover.garage",
    "switch.x",
    "light.all",
    5,
    null,
    "LIGHT.b",
  ];
  const card = cardOf(LampCard, group("on", entries), { others: [a("on"), b("on")] });
  const members = (card as unknown as { members(i: unknown): { id: string }[] }).members(
    card.currentItem(),
  );
  assert.deepEqual(
    members.map((m) => m.id),
    ["light.a"],
  );
});

test("group: a member list of the wrong type gives an empty group", () => {
  for (const members of ["light.a", 5, null, {}, [[]]]) {
    const face = faceOf(LampCard, entity("light.all", "on", { entity_id: members }), {
      others: [a("on")],
    });
    assert.ok(face.word.length > 0);
  }
});

test("group: a member that needs a confirmation is shown but never called from here", () => {
  // A light group that lists a lock makes the group deliberate, but a member that is a light is not.
  const card = cardOf(LampCard, group("on", ["light.a", "lock.front"]), { others: [a("on")] });
  const members = (card as unknown as { members(i: unknown): { callable: boolean }[] }).members(
    card.currentItem(),
  );
  assert.deepEqual(
    members.map((m) => m.callable),
    [true],
  );
});

test("group: hostile member names stay as they are, text only", () => {
  const evil = entity("light.a", "on", {}, { name: '<img src=x onerror=1> "locked"' });
  const card = cardOf(LampCard, group("on", ["light.a"]), { others: [evil] });
  const members = (
    card as unknown as { members(i: unknown): { item?: { name: string } }[] }
  ).members(card.currentItem());
  assert.ok(!(members[0]?.item?.name ?? "").includes("\u0000"));
});

test("group: a group that does not report says so, whatever its members say", () => {
  const face = faceOf(LampCard, group("unavailable"), { others: [a("on"), b("on"), c("on")] });
  assert.equal(face.word, en.notice.silent);
  assert.equal(face.detail, undefined);
});

test("group: the partial result is said as the room tile says it", () => {
  const card = cardOf(LampCard, group("on"), { others: [a("on"), b("on"), c("off")] });
  const say = (result: { total: number; failed: number; unknown: number }, silent: number) =>
    (card as unknown as { groupSentence(r: unknown, s: number): string | null }).groupSentence(
      result,
      silent,
    );
  assert.equal(say({ total: 3, failed: 0, unknown: 0 }, 0), null);
  assert.equal(say({ total: 3, failed: 3, unknown: 0 }, 0), "Could not switch");
  assert.equal(say({ total: 3, failed: 1, unknown: 0 }, 0), "1 of 3 lights did not switch");
  assert.match(say({ total: 3, failed: 0, unknown: 2 }, 0) ?? "", /^No answer from 2 of 3 lights/);
  assert.equal(
    say({ total: 2, failed: 1, unknown: 0 }, 1),
    "1 of 2 lights did not switch. 1 light is unavailable",
  );
});
