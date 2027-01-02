// The pure rules of the deliberate dialog (contract 1.3, section 4): when it may open, when it
// closes by itself, and which press of the confirm control counts.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DELIBERATE_ACTION_KEYS,
  deliberateActionKey,
} from "../../../src/cards/base/deliberate-actions.ts";
import {
  CONFIRM_DELAY_MS,
  copyOpen,
  createConfirmGate,
  isNear,
  isStillValid,
  NEAR_TAP_PX,
  planDeliberate,
  SPOIL_FORGET_MS,
} from "../../../src/cards/base/deliberate-plan.ts";
import type { HomeSnapshot } from "../../../src/home/types.ts";
import { entity, snapshotOf } from "../data/support/snapshots.ts";

const lock = entity("lock.front", "locked", {}, { name: "Front door" });
const house = (over: Partial<HomeSnapshot> = {}): HomeSnapshot => ({
  ...snapshotOf({
    entities: [
      lock,
      entity("light.lamp", "on"),
      entity("cover.dead", "unavailable"),
      entity("lock.silent", "locked", {}, { noState: true }),
    ],
  }),
  ...over,
});
const unlock = { entityId: "lock.front", service: "unlock" };

function reason(
  home: HomeSnapshot | undefined | null,
  request: Parameters<typeof planDeliberate>[1],
): string {
  const plan = planDeliberate(home, request);
  return plan.ok ? "ok" : plan.reason;
}

test("a live house and a known action open the dialog, with the kind and the words to use", () => {
  const plan = planDeliberate(house(), unlock);
  assert.ok(plan.ok);
  assert.equal(plan.key, "lock.unlock");
  assert.equal(plan.kind, "lock");
  assert.equal(plan.entity, lock);
});

test("it works on live data only", () => {
  assert.equal(reason(undefined, unlock), "no_home");
  assert.equal(reason(null, unlock), "no_home");
  for (const freshness of ["loading", "stale"] as const) {
    assert.equal(reason(house({ freshness }), unlock), "not_live", freshness);
  }
  for (const connection of ["reconnecting", "offline"] as const) {
    assert.equal(reason(house({ connection }), unlock), "not_live", connection);
  }
});

test("an unknown entity, no state and an unavailable entity do not open it", () => {
  assert.equal(reason(house(), { entityId: "lock.nothing", service: "unlock" }), "unknown_entity");
  assert.equal(reason(house(), { entityId: "lock.silent", service: "unlock" }), "no_state");
  assert.equal(reason(house(), { entityId: "cover.dead", service: "open_cover" }), "unavailable");
});

test("toggle is never offered, in any spelling", () => {
  for (const service of ["toggle", "Toggle", " toggle ", "TOGGLE\t"]) {
    assert.equal(reason(house(), { entityId: "lock.front", service }), "toggle", service);
  }
});

test("an action without words of ours is refused", () => {
  for (const service of [
    "alarm_trigger",
    "turn_on",
    "",
    "Unlock",
    "unlock ",
    "constructor",
    "__proto__",
  ]) {
    assert.equal(reason(house(), { entityId: "lock.front", service }), "action", service);
  }
});

test("something harmless by its kind has words too: an administrator can put it on the list", () => {
  assert.equal(reason(house(), { entityId: "light.lamp", service: "turn_on" }), "ok");
  assert.equal(deliberateActionKey("switch", "turn_off"), "turn_off");
  assert.equal(deliberateActionKey("input_number", "set_value"), "other");
  assert.equal(deliberateActionKey("constructor", "__proto__"), "other");
  // What protects something keeps its own list: a word that says too little is no answer there.
  for (const domain of [
    "lock",
    "alarm_control_panel",
    "cover",
    "valve",
    "siren",
    "group",
    "script",
  ]) {
    assert.equal(deliberateActionKey(domain, "press"), null, domain);
  }
});

test("a lamp group with a lock in it is refused: the general words say too little for a lock", () => {
  const home = snapshotOf({
    entities: [
      entity("lock.front", "locked"),
      entity("light.lamp", "on"),
      entity("light.all", "on", { entity_id: ["light.lamp", "lock.front"] }),
      entity("light.lamps", "on", { entity_id: ["light.lamp"] }),
    ],
  });
  assert.equal(reason(home, { entityId: "light.all", service: "turn_off" }), "action");
  assert.equal(reason(home, { entityId: "light.lamps", service: "turn_off" }), "ok");
});

test("data with a problem is refused, a position is fine", () => {
  const home = snapshotOf({
    entities: [entity("cover.garage", "closed", { device_class: "garage" })],
  });
  const cover = (data: unknown) => ({
    entityId: "cover.garage",
    service: "set_cover_position",
    data: data as never,
  });
  assert.equal(reason(home, cover({ position: 0 })), "ok");
  assert.equal(reason(home, cover({ position: 101 })), "data");
  assert.equal(reason(home, cover({ tilt_position: 5 })), "data");
  assert.equal(reason(home, cover({ area_id: "x" })), "data");
  assert.equal(
    reason(home, { entityId: "cover.garage", service: "open_cover", data: { position: 1 } }),
    "data",
  );
});

test("every confirmable action is a pair of a domain and a service, none is toggle or alarm_trigger", () => {
  assert.ok(DELIBERATE_ACTION_KEYS.length >= 18);
  for (const key of DELIBERATE_ACTION_KEYS) {
    if (!key.includes(".")) continue; // for things that are harmless by their kind
    const [domain, service] = key.split(".") as [string, string];
    assert.equal(deliberateActionKey(domain, service), key);
    assert.notEqual(service, "toggle");
    assert.doesNotMatch(service, /trigger/);
  }
  assert.equal(deliberateActionKey("lock", "toggle"), null);
  assert.equal(deliberateActionKey("alarm_control_panel", "alarm_trigger"), null);
  assert.equal(deliberateActionKey("lock", ""), null);
});

test("it closes when the state or the freshness changes, and not when nothing about it did", () => {
  const home = house();
  const opened = { entityId: "lock.front", entity: lock };
  assert.equal(isStillValid(opened, home), true);
  // another snapshot with the very same entity object stays valid
  assert.equal(isStillValid(opened, { ...home, revision: 2 }), true);
  // a changed state is another object
  const changed = new Map(home.entities).set("lock.front", {
    ...lock,
    state: lock.state === null ? null : { ...lock.state, value: "unlocked" },
  });
  assert.equal(isStillValid(opened, { ...home, entities: changed }), false);
  // another attribute, such as the position of a door that moves, does not close it
  const withState = (over: object) =>
    new Map(home.entities).set("lock.front", {
      ...lock,
      state: lock.state === null ? null : { ...lock.state, ...over },
    });
  const attributes = (over: Record<string, unknown>) =>
    withState({ attributes: new Map(Object.entries(over)) });
  assert.equal(
    isStillValid(opened, { ...home, entities: attributes({ current_position: 40 }) }),
    true,
  );
  // the class, since when, the name and the availability do
  for (const entities of [
    attributes({ device_class: "garage" }),
    withState({ lastChanged: 1 }),
    withState({ availability: "unknown" }),
    new Map(home.entities).set("lock.front", { ...lock, name: "Back door" }),
    new Map(home.entities).set("lock.front", { ...lock, state: null }),
  ]) {
    assert.equal(isStillValid(opened, { ...home, entities }), false);
  }
  // the entity is gone
  assert.equal(isStillValid(opened, { ...home, entities: new Map() }), false);
  // not live any more
  assert.equal(isStillValid(opened, { ...home, freshness: "stale" }), false);
  assert.equal(isStillValid(opened, { ...home, freshness: "loading" }), false);
  assert.equal(isStillValid(opened, { ...home, connection: "reconnecting" }), false);
  assert.equal(isStillValid(opened, { ...home, connection: "offline" }), false);
  assert.equal(isStillValid(opened, undefined), false);
});

test("isNear: a point under or next to a control", () => {
  const rect = { left: 100, top: 200, right: 200, bottom: 250 };
  assert.equal(isNear(rect, 150, 225), true);
  assert.equal(isNear(rect, 100 - NEAR_TAP_PX, 200), true);
  assert.equal(isNear(rect, 100 - NEAR_TAP_PX - 1, 200), false);
  assert.equal(isNear(rect, 150, 250 + NEAR_TAP_PX + 1), false);
  for (const bad of [undefined, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.equal(isNear(rect, bad, 225), false);
    assert.equal(isNear(rect, 150, bad), false);
  }
});

const SHOWN = 10_000;
const READY = SHOWN + CONFIRM_DELAY_MS;

test("a press after the delay counts, once", () => {
  const gate = createConfirmGate(SHOWN);
  gate.pointerDown(READY, true);
  assert.equal(gate.click(READY + 80, true), true);
  // a double tap: the second press does nothing
  gate.pointerDown(READY + 120, true);
  assert.equal(gate.click(READY + 150, true), false);
  assert.equal(gate.click(READY + 5_000, true), false);
});

test("a press before the delay does nothing, also when the click comes after it", () => {
  const gate = createConfirmGate(SHOWN);
  gate.pointerDown(SHOWN + 10, true);
  assert.equal(gate.click(SHOWN + 20, true), false);
  gate.pointerDown(READY - 1, true);
  assert.equal(gate.click(READY + 10, true), false, "pressed before it was armed");
  gate.pointerDown(READY, true);
  assert.equal(gate.click(READY + 10, true), true, "the next press counts");
});

test("a click with no press before it: a person's assistive tool may, a script may not", () => {
  const script = createConfirmGate(SHOWN);
  assert.equal(script.click(READY + 1, false), false);
  assert.equal(script.click(READY + 2, false), false);
  const reader = createConfirmGate(SHOWN);
  assert.equal(reader.click(READY - 1, true), false, "before the delay");
  assert.equal(reader.click(READY + 1, true), true);
  assert.equal(reader.click(READY + 2, true), false, "once");
});

test("the key: Enter or Space counts once, a repeat never", () => {
  for (const key of ["Enter", " "]) {
    const gate = createConfirmGate(SHOWN);
    gate.keyDown(READY, key, false, true);
    assert.equal(gate.click(READY + 1, true), true, key);
    assert.equal(gate.click(READY + 2, true), false, "second click of the same press");
  }
  const held = createConfirmGate(SHOWN);
  held.keyDown(READY, "Enter", true, true);
  assert.equal(held.click(READY + 1, true), false, "a key held from before");
  held.keyDown(READY + 30, "Enter", true, true);
  assert.equal(held.click(READY + 31, true), false);
  // a repeat after a real press takes it back
  const late = createConfirmGate(SHOWN);
  late.keyDown(READY, "Enter", false, true);
  late.keyDown(READY + 500, "Enter", true, true);
  assert.equal(late.click(READY + 501, true), false);
  // other keys press nothing
  const other = createConfirmGate(SHOWN);
  other.keyDown(READY, "a", false, true);
  assert.equal(other.click(READY + 1, false), false);
  other.keyDown(READY, "Tab", false, true);
  assert.equal(other.click(READY + 1, false), false);
});

test("a key pressed before the delay does not count", () => {
  const gate = createConfirmGate(SHOWN);
  gate.keyDown(SHOWN + 100, "Enter", false, true);
  assert.equal(gate.click(READY + 100, true), false);
});

test("a cancelled press does not count", () => {
  const gate = createConfirmGate(SHOWN);
  gate.pointerDown(READY, true);
  gate.cancel(true);
  assert.equal(gate.click(READY + 1, false), false);
});

test("a time that is not a number never arms the gate", () => {
  const gate = createConfirmGate(SHOWN);
  gate.pointerDown(Number.NaN, true);
  assert.equal(gate.click(Number.NaN, true), false);
  assert.equal(gate.armed(Number.POSITIVE_INFINITY), false);
  assert.equal(gate.armed(READY), true);
  assert.equal(gate.armed(READY - 1), false);
});

// Fable's review of wave A, L1: a script could make the press before its click().
test("a press that a script made is ignored: it opens nothing and spoils nothing", () => {
  const pointer = createConfirmGate(SHOWN);
  pointer.pointerDown(READY, false);
  assert.equal(pointer.click(READY + 1, false), false);
  const key = createConfirmGate(SHOWN);
  key.keyDown(READY, "Enter", false, false);
  assert.equal(key.click(READY + 1, false), false);
  // A real press with a click that a script made.
  const mixed = createConfirmGate(SHOWN);
  mixed.pointerDown(READY, true);
  assert.equal(mixed.click(READY + 1, false), false);
  // A script cannot take back that a press came too early.
  const early = createConfirmGate(SHOWN);
  early.pointerDown(SHOWN + 10, true);
  early.cancel(false);
  early.pointerDown(READY, false);
  assert.equal(early.click(READY + 1, true), false);
  // And what a script does never blocks a person.
  const person = createConfirmGate(SHOWN);
  person.pointerDown(SHOWN + 10, false);
  person.keyDown(SHOWN + 10, "Enter", true, false);
  assert.equal(person.click(READY + 1, true), true);
});

// ---------------------------------------------------------------------------
// A spoiled press ends when it is over (a switch or a screen reader clicks without a press)

test("an early press that slid away spoils only until it is over: a later click without a press counts", () => {
  const gate = createConfirmGate(SHOWN);
  gate.pointerDown(SHOWN + 10, true); // too early, then the finger slides off the control
  gate.release(SHOWN + 200, true); // pointerup somewhere else: no click on the control
  assert.equal(gate.click(READY + 1_000, true), true, "the first click of a switch counts");
  assert.equal(gate.click(READY + 1_001, true), false, "and only once");
});

test("a key held from before the dialog spoils only until the key is released", () => {
  const gate = createConfirmGate(SHOWN);
  gate.keyDown(SHOWN + 5, "Tab", true, true);
  gate.release(READY + 100, true); // keyup
  assert.equal(gate.click(READY + 100 + SPOIL_FORGET_MS, true), true);
});

test("the click that belongs to the early press never counts, also when it is held until after the delay", () => {
  for (const wait of [0, 1, SPOIL_FORGET_MS - 1]) {
    const gate = createConfirmGate(SHOWN);
    gate.pointerDown(SHOWN + 10, true);
    gate.release(READY + 400, true);
    assert.equal(gate.click(READY + 400 + wait, true), false, `${wait} ms after the release`);
  }
  const key = createConfirmGate(SHOWN);
  key.keyDown(SHOWN + 10, " ", false, true);
  key.release(READY + 300, true); // a key is clicked when it is released
  assert.equal(key.click(READY + 301, true), false);
});

test("the spoil is forgotten after SPOIL_FORGET_MS from the release, not from the press", () => {
  const justBefore = createConfirmGate(SHOWN);
  justBefore.pointerDown(SHOWN + 10, true);
  justBefore.release(READY + 5_000, true);
  assert.equal(justBefore.click(READY + 5_000 + SPOIL_FORGET_MS - 1, true), false);
  const after = createConfirmGate(SHOWN);
  after.pointerDown(SHOWN + 10, true);
  after.release(READY + 5_000, true);
  assert.equal(after.click(READY + 5_000 + SPOIL_FORGET_MS, true), true);
});

test("only the first release ends the spoil: another pointer that goes up later does not start it again", () => {
  const gate = createConfirmGate(SHOWN);
  gate.pointerDown(SHOWN + 10, true);
  gate.release(SHOWN + 100, true);
  gate.release(READY + 1_000, true); // the press that made the click of a switch's label, say
  assert.equal(gate.click(READY + 1_001, true), true);
});

test("a release that a script made, or one without a spoiled press, changes nothing", () => {
  const script = createConfirmGate(SHOWN);
  script.pointerDown(SHOWN + 10, true);
  script.release(READY, false);
  assert.equal(script.click(READY + SPOIL_FORGET_MS * 3, true), false, "still spoiled");
  const idle = createConfirmGate(SHOWN);
  idle.release(READY, true);
  idle.pointerDown(READY + 10, true);
  assert.equal(idle.click(READY + 20, true), true, "a good press is not spoiled by a release");
  // a new press after a release starts again
  const again = createConfirmGate(SHOWN);
  again.pointerDown(SHOWN + 10, true);
  again.release(SHOWN + 50, true);
  again.pointerDown(SHOWN + 60, true);
  assert.equal(again.click(READY + 1, true), false, "the second press was early too");
});

// ---------------------------------------------------------------------------
// A request is copied once, and only the copy is judged and shown

test("copyOpen reads each field once and gives a frozen copy", () => {
  const reads = { entityId: 0, service: 0, data: 0 };
  const request = {
    get entityId() {
      reads.entityId += 1;
      return "cover.garage";
    },
    get service() {
      reads.service += 1;
      return reads.service === 1 ? "set_cover_position" : "close_cover";
    },
    get data() {
      reads.data += 1;
      return { position: reads.data === 1 ? 50 : 100 };
    },
  };
  const copy = copyOpen(request);
  assert.deepEqual(reads, { entityId: 1, service: 1, data: 1 });
  assert.deepEqual(copy, {
    entityId: "cover.garage",
    service: "set_cover_position",
    data: { position: 50 },
  });
  assert.ok(Object.isFrozen(copy));
  assert.ok(Object.isFrozen(copy.data));
});

test("copyOpen copies the data of a plain object, and does not copy a getter's value out of it", () => {
  const data = { position: 20 };
  const copy = copyOpen({ entityId: "cover.garage", service: "set_cover_position", data });
  data.position = 90;
  assert.deepEqual(copy.data, { position: 20 });
  let reads = 0;
  const tricky = Object.defineProperty({}, "position", {
    enumerable: true,
    get() {
      reads += 1;
      return reads === 1 ? 10 : 90;
    },
  });
  const tricked = copyOpen({
    entityId: "cover.garage",
    service: "set_cover_position",
    data: tricky,
  });
  assert.equal(reads, 0, "a getter is never run");
  const home = house({
    ...snapshotOf({ entities: [entity("cover.garage", "closed", { device_class: "garage" })] }),
  });
  assert.equal(reason(home, tricked), "data");
});

test("copyOpen keeps data that is not a plain object as it is, so that the plan refuses it", () => {
  const home = house({
    ...snapshotOf({ entities: [entity("cover.garage", "closed", { device_class: "garage" })] }),
  });
  for (const data of [new Map([["position", 1]]), [1], "text", Object.create({ position: 1 })]) {
    const copy = copyOpen({
      entityId: "cover.garage",
      service: "set_cover_position",
      data: data as never,
    });
    assert.equal(reason(home, copy), "data", String(data));
  }
});
