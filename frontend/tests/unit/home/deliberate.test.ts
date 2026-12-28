import assert from "node:assert/strict";
import { test } from "node:test";
import {
  assertActionShape,
  DELIBERATE_MAX_VISITED,
  FORBIDDEN_DATA_KEYS,
  forbiddenDataKey,
  requiresDeliberateAction,
} from "../../../src/home/deliberate.ts";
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
  assert.equal(check(make("cover.plain")), false);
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
  assert.equal(check(make("group.junk", { entity_id: [1, null, "__proto__", { x: 1 }] })), false);
  assert.equal(check(make("group.str", { entity_id: "lock.front" }), [lock]), false);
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

test("a very large tree fails closed, a cycle does not", () => {
  const ids = Array.from({ length: DELIBERATE_MAX_VISITED + 50 }, (_, i) => `light.l${i}`);
  const lamps = ids.map((id) => make(id));
  assert.equal(check(make("light.big", { entity_id: ids }), lamps), true);
  const small = ids.slice(0, 50);
  assert.equal(check(make("light.small", { entity_id: small }), lamps), false);
});

test("service data may not name a target", () => {
  for (const key of FORBIDDEN_DATA_KEYS) {
    assert.equal(forbiddenDataKey({ [key]: "x" }), key);
  }
  assert.equal(forbiddenDataKey({ brightness: 50, transition: 2 }), null);
  assert.equal(forbiddenDataKey(undefined), null);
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

test("the group domain has no actions", () => {
  assert.throws(() => assertActionShape({ entityId: "group.all", service: "toggle" }), {
    code: "invalid",
  });
  assert.doesNotThrow(() => assertActionShape({ entityId: "light.all", service: "toggle" }));
});
