import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ALLOWED_DATA_KEYS,
  assertActionShape,
  assertDeliberate,
  createDeliberateIntent,
  createIntentLedger,
  DELIBERATE_MAX_AGE_MS,
  DELIBERATE_MAX_VISITED,
  dataProblem,
  requiresDeliberateAction,
} from "../../../src/home/deliberate.ts";
import { HomeSourceError } from "../../../src/home/errors.ts";
import type { Entity } from "../../../src/home/types.ts";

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

test("a group or scene whose members are not visible needs it", () => {
  assert.equal(check({ ...make("group.x"), state: null }), true, "group without state");
  assert.equal(check(make("scene.x")), true, "scene without a member list");
  assert.equal(check(make("group.x", { entity_id: "lock.front" })), true, "a list that is no list");
  assert.equal(check(make("scene.night", { entity_id: ["light.a"] }), [make("light.a")]), false);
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
    assert.equal(dataProblem({ [key]: "x" }), `has a key that is not allowed: ${key}`);
  }
  assert.match(dataProblem(JSON.parse('{"__proto__": 1}')) ?? "", /not allowed: __proto__/);
  for (const key of ALLOWED_DATA_KEYS) {
    assert.doesNotMatch(key, /_id$|target/, "an allowed key never names a target");
  }
  assert.equal(dataProblem({ brightness: 50, transition: 2 }), null);
  assert.equal(dataProblem(undefined), null);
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
    assert.notEqual(dataProblem(data), null, name);
    assert.throws(
      () => assertActionShape({ entityId: "light.a", service: "turn_on", data: data as never }),
      { code: "invalid" },
      name,
    );
  }
  assert.equal(dataProblem({}), null);
  assert.equal(dataProblem(Object.assign(Object.create(null), { position: 0 })), null);
});

test("every allowed key takes only values that make sense", () => {
  const good: Record<string, unknown[]> = {
    brightness: [0, 255],
    brightness_pct: [0, 100],
    code: ["1234", "a".repeat(64)],
    color_temp_kelvin: [2000, 6500],
    position: [0, 100],
    temperature: [-10, 21.5],
    tilt_position: [0, 100],
    transition: [0, 2.5],
  };
  const never = [Number.NaN, Number.POSITIVE_INFINITY, null, undefined, true, {}, [], ["x"], [1]];
  assert.deepEqual(Object.keys(good).sort(), [...ALLOWED_DATA_KEYS].sort());
  for (const key of ALLOWED_DATA_KEYS) {
    for (const value of good[key] ?? []) assert.equal(dataProblem({ [key]: value }), null, key);
    const bad = key === "code" ? ["", "a".repeat(65), 1234] : ["50", -101, 1e9];
    for (const value of [...never, ...bad]) {
      assert.equal(dataProblem({ [key]: value }), `has a value that is not valid: ${key}`);
    }
  }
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
