import assert from "node:assert/strict";
import { test } from "node:test";
import { requiresDeliberateAction } from "../../../src/home/deliberate.ts";
import type { Entity } from "../../../src/home/types.ts";

function make(id: string, attributes: Record<string, unknown> = {}): Entity {
  return {
    id,
    domain: id.split(".")[0]!,
    name: id,
    deviceId: null,
    areaId: null,
    hidden: false,
    category: null,
    registered: true,
    iconName: null,
    state: { value: "on", availability: "available", attributes: new Map(Object.entries(attributes)), lastChanged: 0 },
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
  assert.equal(check(make("group.lamps", { entity_id: ["light.a", "light.b"] }), [make("light.a"), make("light.b")]), false);
  const a = make("group.a", { entity_id: ["group.b"] });
  const b = make("group.b", { entity_id: ["group.a"] });
  assert.equal(check(a, [b]), false);
  assert.equal(check(make("group.junk", { entity_id: [1, null, "__proto__", { x: 1 }] })), false);
  assert.equal(check(make("group.str", { entity_id: "lock.front" }), [lock]), false);
});
