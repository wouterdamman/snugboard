import assert from "node:assert/strict";
import { test } from "node:test";
import { dataProblem } from "../../../src/home/action-data.ts";
import {
  assertActionShape,
  assertDeliberate,
  createIntentLedger,
  DELIBERATE_MAX_AGE_MS,
  DELIBERATE_MAX_VISITED,
  needsConfirmation,
  requiresDeliberateAction,
  stopsAtOnce,
} from "../../../src/home/deliberate.ts";
import { createDeliberateIntent } from "../../../src/home/deliberate-intent.ts";
import { HomeSourceError } from "../../../src/home/errors.ts";
import type { Entity } from "../../../src/home/types.ts";
import { ALLOWED_DATA_KEYS } from "./support/data-keys.ts";

function make(id: string, attributes: Record<string, unknown> = {}): Entity {
  return {
    id,
    domain: id.split(".")[0] ?? "",
    name: id,
    deviceId: null,
    areaId: null,
    hidden: false,
    category: null,
    registered: true,
    iconName: null,
    state: {
      value: "on",
      availability: "available",
      attributes: new Map(Object.entries(attributes)),
      lastChanged: 0,
    },
  };
}

function check(entity: Entity, others: Entity[] = []): boolean {
  const all = new Map([entity, ...others].map((e) => [e.id, e]));
  return requiresDeliberateAction(entity, (id) => all.get(id));
}

test("locks, alarm panels, garage doors, gates and doors need a deliberate step", () => {
  assert.equal(check(make("lock.front")), true);
  assert.equal(check(make("alarm_control_panel.house")), true);
  for (const device_class of ["garage", "gate", "door"]) {
    assert.equal(check(make("cover.x", { device_class })), true, device_class);
  }
});

test("lamps, blinds and switches do not", () => {
  assert.equal(check(make("light.lamp")), false);
  assert.equal(check(make("switch.plug")), false);
  assert.equal(check(make("cover.blind", { device_class: "blind" })), false);
});

test("a cover needs it unless it is visibly harmless", () => {
  for (const device_class of ["door", "garage", "gate", "window", "unknown_class", ""]) {
    assert.equal(check(make("cover.x", { device_class })), true, device_class);
  }
  for (const device_class of ["awning", "blind", "curtain", "damper", "shade", "shutter"]) {
    assert.equal(check(make("cover.x", { device_class })), false, device_class);
  }
  assert.equal(check(make("cover.plain")), true, "no device class");
  assert.equal(check({ ...make("cover.nostate"), state: null }), true, "no state");
  assert.equal(
    check({ ...make("cover.blind", { device_class: "BLIND " }) }),
    false,
    "case and spaces",
  );
});

test("valves and sirens need it", () => {
  assert.equal(check(make("valve.water")), true);
  assert.equal(check(make("siren.hall")), true);
});

test("a group whose members are not visible needs it", () => {
  assert.equal(check({ ...make("group.x"), state: null }), true, "group without state");
  assert.equal(check(make("scene.x")), true, "a scene asks by itself");
  assert.equal(check(make("group.x", { entity_id: "lock.front" })), true, "a list that is no list");
  assert.equal(check(make("group.night", { entity_id: ["light.a"] }), [make("light.a")]), false);
  const cover = { ...make("cover.nostate"), state: null };
  assert.equal(check(make("light.room", { entity_id: ["cover.nostate"] }), [cover]), true);
  const hidden = { ...make("group.hidden"), state: null };
  assert.equal(check(make("light.room", { entity_id: ["group.hidden"] }), [hidden]), true);
});

test("ids with capitals or spaces do not slip past the rule", () => {
  const group = (member: string) => make("light.room", { entity_id: [member] });
  assert.equal(check(group("Lock.Front")), true);
  assert.equal(check(group(" lock.front")), true);
  assert.equal(check(group("COVER.garage")), true);
  assert.equal(check(group("  Alarm_Control_Panel.home ")), true);
  assert.equal(check(group("light.hall")), false);
  const lock = make("lock.front");
  assert.equal(check(group("LOCK.FRONT"), [lock]), true, "found through its normal id");
  assert.equal(check(make("Lock.Front")), true);
});

test("a group needs it when one member does, and cycles and junk do not break it", () => {
  const lock = make("lock.front");
  assert.equal(check(make("group.all", { entity_id: ["light.a", "lock.front"] }), [lock]), true);
  assert.equal(
    check(make("group.lamps", { entity_id: ["light.a", "light.b"] }), [
      make("light.a"),
      make("light.b"),
    ]),
    false,
  );
  const a = make("group.a", { entity_id: ["group.b"] });
  const b = make("group.b", { entity_id: ["group.a"] });
  assert.equal(check(a, [b]), false);
  assert.equal(check(make("group.odd", { entity_id: ["__proto__", "constructor"] })), false);
  assert.equal(check(make("group.str", { entity_id: "lock.front" }), [lock]), true);
});

test("a lock behind many nested groups still needs it", () => {
  const lock = make("lock.front");
  const chain: Entity[] = [];
  for (let i = 0; i < 20; i += 1) {
    chain.push(make(`group.g${i}`, { entity_id: [i === 19 ? "lock.front" : `group.g${i + 1}`] }));
  }
  assert.equal(check(chain[0] as Entity, [...chain, lock]), true);
});

test("a member that is not in the snapshot is judged by its id", () => {
  const group = (member: string) => make("light.room", { entity_id: [member] });
  assert.equal(check(group("lock.hidden")), true);
  assert.equal(check(group("alarm_control_panel.hidden")), true);
  assert.equal(check(group("cover.hidden")), true, "its device class is unknown");
  assert.equal(check(group("group.hidden")), true, "its members are unknown");
  assert.equal(check(group("light.hidden")), false);
  assert.equal(check(group("__proto__")), false);
});

test("a member list or a cover class of a shape we do not know needs it", () => {
  const lock = make("lock.front");
  for (const entity_id of ["lock.front", "light.a", null, 5, { 0: "lock.front" }, new Set()]) {
    assert.equal(check(make("light.g", { entity_id }), [lock]), true, JSON.stringify(entity_id));
  }
  for (const member of [["lock.front"], 1, null, { id: "light.a" }]) {
    const light = make("light.g", { entity_id: ["light.a", member] });
    assert.equal(check(light, [lock]), true, JSON.stringify(member));
  }
  assert.equal(check(make("light.g", { entity_id: [] })), false, "an empty list");
  for (const device_class of [["shutter"], { toString: () => "shutter" }, 5, null, true]) {
    assert.equal(check(make("cover.x", { device_class })), true, JSON.stringify(device_class));
  }
});

test("a very large tree fails closed, a cycle does not", () => {
  const ids = Array.from({ length: DELIBERATE_MAX_VISITED + 50 }, (_, i) => `light.l${i}`);
  const lamps = ids.map((id) => make(id));
  assert.equal(check(make("light.big", { entity_id: ids }), lamps), true);
  const small = ids.slice(0, 50);
  assert.equal(check(make("light.small", { entity_id: small }), lamps), false);
});

test("service data may not name a target", () => {
  for (const key of [
    "entity_id",
    "area_id",
    "device_id",
    "floor_id",
    "label_id",
    "Area_Id",
    " area_id",
    "target",
    "some_new_target_id",
    "constructor",
  ]) {
    assert.equal(
      dataProblem({ [key]: "x" }, "light.a", "turn_on"),
      `has a key that is not allowed for this service: ${key}`,
    );
  }
  assert.match(
    dataProblem(JSON.parse('{"__proto__": 1}'), "light.a", "turn_on") ?? "",
    /not allowed for this service: __proto__/,
  );
  for (const key of ALLOWED_DATA_KEYS) {
    assert.doesNotMatch(key, /_id$|^target$/, "an allowed key never names a target");
  }
  assert.equal(dataProblem({ brightness: 50, transition: 2 }, "light.a", "turn_on"), null);
  assert.equal(dataProblem(undefined, "light.a", "turn_on"), null);
  assert.throws(
    () =>
      assertActionShape({
        entityId: "cover.blind",
        service: "open_cover",
        data: { area_id: "garage" },
      }),
    {
      code: "invalid",
    },
  );
});

test("service data is a plain object, whatever hides in it", () => {
  class Custom {
    brightness = 10;
  }
  const inherited = Object.create({ area_id: "garage" }) as object;
  const hidden = Object.defineProperty({ brightness: 10 }, "area_id", { value: "garage" });
  const getter = Object.defineProperty({}, "brightness", { get: () => 10, enumerable: true });
  const cases: [string, unknown][] = [
    ["null", null],
    ["a text", "area_id"],
    ["a number", 5],
    ["a list", ["area_id"]],
    ["an empty list", []],
    ["a Map", new Map([["area_id", "garage"]])],
    ["an object of a class", new Custom()],
    ["a target in the prototype", inherited],
    ["a target that is not enumerable", hidden],
    ["a key that is a symbol", { [Symbol("area_id")]: "garage" }],
    ["a getter", getter],
    ["a function", () => ({})],
  ];
  for (const [name, data] of cases) {
    assert.notEqual(dataProblem(data, "light.a", "turn_on"), null, name);
    assert.throws(
      () => assertActionShape({ entityId: "light.a", service: "turn_on", data: data as never }),
      { code: "invalid" },
      name,
    );
  }
  assert.equal(dataProblem({}, "light.a", "turn_on"), null);
  assert.equal(
    dataProblem(Object.assign(Object.create(null), { brightness: 0 }), "light.a", "turn_on"),
    null,
  );
});

test("a getter in the data is refused as a getter, and is never run", () => {
  let runs = 0;
  const data = Object.defineProperty({}, "brightness", {
    get: () => {
      runs += 1;
      return 10;
    },
    enumerable: true,
  });
  assert.equal(
    dataProblem(data, "light.a", "turn_on"),
    "has a value that is not plain: brightness",
  );
  const quiet = Object.defineProperty({}, "brightness", { value: 10, enumerable: false });
  assert.equal(
    dataProblem(quiet, "light.a", "turn_on"),
    "has a value that is not plain: brightness",
    "a value that would not be sent is refused too",
  );
  assert.equal(runs, 0);
});

test("the error about a code never repeats the code", () => {
  const canary = "canary-".repeat(12);
  assert.throws(
    () => assertActionShape({ entityId: "lock.a", service: "unlock", data: { code: canary } }),
    (error: Error) => !error.message.includes("canary"),
  );
});

test("the group domain has no actions", () => {
  assert.throws(() => assertActionShape({ entityId: "group.all", service: "toggle" }), {
    code: "invalid",
  });
  assert.doesNotThrow(() => assertActionShape({ entityId: "light.all", service: "toggle" }));
});

function attempt(
  entity: Entity,
  action: Parameters<typeof assertDeliberate>[0],
  over: Partial<Parameters<typeof assertDeliberate>[3]> = {},
): string {
  try {
    assertDeliberate(action, entity, () => undefined, {
      now: 1_000_000,
      freshness: "live",
      ledger: createIntentLedger(),
      ...over,
    });
    return "ok";
  } catch (error) {
    return error instanceof HomeSourceError ? error.code : String(error);
  }
}

test("assertDeliberate: no step needed for a lamp, even with a wrong confirmation", () => {
  assert.equal(attempt(make("light.lamp"), { entityId: "light.lamp", service: "toggle" }), "ok");
});

test("assertDeliberate: the whole check in one place", () => {
  const lock = make("lock.front");
  const base = { entityId: "lock.front", service: "unlock" };
  const intent = (over = {}) => ({ ...createDeliberateIntent(base, 1_000_000), ...over });
  assert.equal(attempt(lock, base), "deliberate_required", "none");
  assert.equal(attempt(lock, { ...base, deliberate: intent() }), "ok");
  assert.equal(
    attempt(lock, { ...base, deliberate: intent({ entityId: "lock.back" }) }),
    "deliberate_required",
  );
  assert.equal(
    attempt(lock, { ...base, deliberate: intent({ service: "lock" }) }),
    "deliberate_required",
  );
  assert.equal(
    attempt(lock, { ...base, data: { code: "1" }, deliberate: intent() }),
    "deliberate_required",
  );
  assert.equal(attempt(lock, { ...base, deliberate: intent({ id: "" }) }), "deliberate_required");
  for (const confirmedAt of [
    1_000_001,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    1_000_000 - DELIBERATE_MAX_AGE_MS - 1,
  ]) {
    assert.equal(
      attempt(lock, { ...base, deliberate: intent({ confirmedAt }) }),
      "deliberate_required",
      String(confirmedAt),
    );
  }
  assert.equal(
    attempt(lock, {
      ...base,
      deliberate: intent({ confirmedAt: 1_000_000 - DELIBERATE_MAX_AGE_MS }),
    }),
    "ok",
  );
  assert.equal(
    attempt(lock, { ...base, deliberate: intent() }, { freshness: "stale" }),
    "not_connected",
  );
  assert.equal(
    attempt(lock, { ...base, deliberate: intent() }, { freshness: "loading" }),
    "not_connected",
  );
  assert.equal(
    attempt(lock, {
      entityId: "lock.front",
      service: "toggle",
      deliberate: intent({ service: "toggle" }),
    }),
    "invalid",
  );
  assert.equal(
    attempt(lock, {
      entityId: "lock.front",
      service: " Toggle ",
      deliberate: intent({ service: " Toggle " }),
    }),
    "invalid",
  );
});

test("assertDeliberate: data is compared whatever the order of the keys", () => {
  const lock = make("lock.front");
  const base = { entityId: "lock.front", service: "unlock", data: { a: 1, b: "x" } };
  const intent = createDeliberateIntent({ ...base, data: { b: "x", a: 1 } }, 1_000_000);
  assert.equal(attempt(lock, { ...base, deliberate: intent }), "ok");
});

test("assertDeliberate: one confirmation is good for one call", () => {
  const lock = make("lock.front");
  const base = { entityId: "lock.front", service: "unlock" };
  const ledger = createIntentLedger();
  const intent = createDeliberateIntent(base, 1_000_000);
  assert.equal(attempt(lock, { ...base, deliberate: intent }, { ledger }), "ok");
  assert.equal(attempt(lock, { ...base, deliberate: intent }, { ledger }), "deliberate_required");
  const other = createDeliberateIntent(base, 1_000_000);
  assert.notEqual(other.id, intent.id, "every confirmation has its own id");
  assert.equal(attempt(lock, { ...base, deliberate: other }, { ledger }), "ok");
});

test("assertActionShape ignores capitals and spaces in the domain", () => {
  assert.throws(() => assertActionShape({ entityId: " Group.all", service: "turn_on" }), {
    code: "invalid",
  });
});

test("createDeliberateIntent keeps a copy of the data, so a later change is refused", () => {
  const lock = make("lock.front");
  const data: Record<string, number | readonly number[]> = { position: 0, list: [1, 2] };
  const base = { entityId: "lock.front", service: "unlock", data };
  const intent = createDeliberateIntent(base, 1_000_000);
  assert.notEqual(intent.data, data, "a copy, not the same object");
  assert.ok(Object.isFrozen(intent.data));
  assert.ok(Object.isFrozen(intent.data?.list));
  // The person confirmed position 0. The same object is changed to 100 before the call.
  data.position = 100;
  assert.equal(attempt(lock, { ...base, deliberate: intent }), "deliberate_required");
  (data.list as number[]).push(3);
  data.position = 0;
  assert.equal(
    attempt(lock, { ...base, deliberate: intent }),
    "deliberate_required",
    "array changed",
  );
  (data.list as number[]).pop();
  assert.equal(attempt(lock, { ...base, deliberate: intent }), "ok", "back to what was confirmed");
});

/** A garage door that moves and can stop: the one case that needs no confirmation. */
function moving(value = "opening", attributes: Record<string, unknown> = {}, id = "cover.a") {
  const entity = make(id, { device_class: "garage", supported_features: 11, ...attributes });
  return { ...entity, state: entity.state && { ...entity.state, value } };
}
const STOP = { entityId: "cover.a", service: "stop_cover" };

test("stopping a garage door or a gate that moves goes at once", () => {
  for (const state of ["opening", "closing"]) {
    for (const device_class of ["garage", "gate"]) {
      const door = moving(state, { device_class });
      assert.equal(stopsAtOnce(STOP, door, "live"), true, `${state} ${device_class}`);
      assert.equal(attempt(door, STOP), "ok");
      assert.equal(
        needsConfirmation(STOP, door, () => undefined, "live"),
        false,
      );
    }
  }
});

test("every other stop, and every other action on the same moving door, still asks", () => {
  const cases: [string, Entity, { service?: string; entityId?: string; data?: object }?][] = [
    ["it stands open", moving("open")],
    ["it is closed", moving("closed")],
    ["a state that only looks like moving", moving("Opening")],
    ["a state we do not know", moving("stopped")],
    ["no class", moving("opening", { device_class: undefined })],
    ["a door", moving("opening", { device_class: "door" })],
    ["a window", moving("opening", { device_class: "window" })],
    ["a class with other capitals", moving("opening", { device_class: "Garage" })],
    ["a class that is no text", moving("opening", { device_class: ["garage"] })],
    ["it cannot stop", moving("opening", { supported_features: 3 })],
    ["it does not say what it can", moving("opening", { supported_features: undefined })],
    ["what it can is no number", moving("opening", { supported_features: "11" })],
    ["what it can is not whole", moving("opening", { supported_features: 8.5 })],
    ["a group of covers", moving("opening", { entity_id: ["cover.b", "cover.c"] })],
    ["a group without members", moving("opening", { entity_id: [] })],
    ["a member list of a strange shape", moving("opening", { entity_id: undefined })],
    ["open", moving(), { service: "open_cover" }],
    ["close", moving(), { service: "close_cover" }],
    ["toggle", moving(), { service: "toggle" }],
    ["stop the slats", moving(), { service: "stop_cover_tilt" }],
    ["other capitals", moving(), { service: "STOP_COVER" }],
    ["a space", moving(), { service: "stop_cover " }],
    ["empty data", moving(), { data: {} }],
    ["data", moving(), { data: { position: 100 } }],
    ["another entity", moving(), { entityId: "cover.b" }],
    ["a valve", moving("opening", {}, "valve.a"), { entityId: "valve.a" }],
    ["a lock", moving("opening", {}, "lock.a"), { entityId: "lock.a" }],
  ];
  for (const [name, entity, over] of cases) {
    const action = { ...STOP, ...over } as Parameters<typeof assertDeliberate>[0];
    assert.equal(stopsAtOnce(action, entity, "live"), false, name);
    assert.equal(
      needsConfirmation(action, entity, () => undefined, "live"),
      true,
      name,
    );
    assert.notEqual(attempt(entity, action), "ok", name);
  }
});

test("a stop on old data, without a state or while unavailable never goes at once", () => {
  for (const freshness of ["stale", "loading"] as const) {
    assert.equal(stopsAtOnce(STOP, moving(), freshness), false, freshness);
    assert.equal(attempt(moving(), STOP, { freshness }), "not_connected", freshness);
  }
  const door = moving();
  assert.equal(stopsAtOnce(STOP, { ...door, state: null }, "live"), false);
  for (const availability of ["unavailable", "unknown"] as const) {
    const state = door.state && { ...door.state, availability };
    assert.equal(stopsAtOnce(STOP, { ...door, state }, "live"), false, availability);
  }
});
