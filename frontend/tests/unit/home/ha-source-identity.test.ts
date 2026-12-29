// An entity whose content did not change keeps its object, also after a reconnect, when Home
// Assistant replaces every state object, and one changed state in a house of 2,000 entities does
// not walk through the attributes of the others (contract 1.2, section 1). The numbers are printed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createHugeHouse } from "../../../demo/houses/huge.ts";
import { createHaSource } from "../../../src/home/ha/source.ts";
import type { HomeSnapshot } from "../../../src/home/types.ts";
import type { Hass } from "../../../src/types.ts";
import { createTestPage, flush, NOW } from "./support/ha-harness.ts";

type Records = Record<string, Record<string, unknown>>;

/** A house of Home Assistant records in which every walk through an attribute map is counted. */
function countingHouse() {
  const house = createHugeHouse();
  const walks = { count: 0 };
  const registry: Records = {};
  const devices: Records = {};
  const areas: Records = {};
  const floors: Records = {};
  for (const floor of house.floors)
    floors[floor.id] = { floor_id: floor.id, name: floor.name, level: floor.level };
  for (const area of house.areas) {
    areas[area.id] = {
      area_id: area.id,
      name: area.name,
      floor_id: area.floorId,
      temperature_entity_id: area.temperatureEntityId,
      humidity_entity_id: area.humidityEntityId,
    };
  }
  for (const device of house.devices) {
    devices[device.id] = { id: device.id, name: device.name, area_id: device.areaId };
  }
  const attributesOf = new Map<string, Record<string, unknown>>();
  const values = new Map<string, string>();
  for (const entity of house.entities) {
    registry[entity.id] = {
      entity_id: entity.id,
      name: entity.name,
      device_id: entity.deviceId ?? undefined,
      area_id: entity.areaId ?? undefined,
    };
    if (entity.state !== null) {
      attributesOf.set(entity.id, Object.fromEntries(entity.state.attributes));
      values.set(entity.id, entity.state.value);
    }
  }
  const recordOf = (id: string) => ({
    entity_id: id,
    state: values.get(id),
    attributes: new Proxy(
      { ...attributesOf.get(id) },
      {
        ownKeys(target) {
          walks.count += 1;
          return Reflect.ownKeys(target);
        },
      },
    ),
    last_changed: "2026-12-29T10:00:00.000Z",
    last_updated: "2026-12-29T10:00:00.000Z",
  });
  let states: Records = {};
  for (const id of values.keys()) states[id] = recordOf(id);
  const hass = (connected = true): Hass => ({
    connected,
    states,
    entities: registry,
    devices,
    areas,
    floors,
  });
  return {
    house,
    walks,
    hass,
    change(id: string, value: string): void {
      values.set(id, value);
      states = { ...states, [id]: recordOf(id) };
    },
    replace(): void {
      const next: Records = {};
      for (const id of Object.keys(states)) next[id] = recordOf(id);
      states = next;
    },
  };
}

async function started() {
  const world = countingHouse();
  const source = createHaSource(
    { now: () => NOW, setTimeout: () => 0, clearTimeout: () => {} },
    createTestPage(),
  );
  const seen: HomeSnapshot[] = [];
  source.subscribe((home) => seen.push(home));
  source.update(world.hass());
  await flush();
  return { world, source, last: () => seen[seen.length - 1] as HomeSnapshot, seen };
}

test("one changed state walks the attributes of that entity only, and keeps every other object", async () => {
  const { world, source, last } = await started();
  const first = last();
  assert.equal(first.entities.size, 2000);
  assert.ok(
    world.walks.count >= 1900,
    `the first read walks every entity once, ${world.walks.count}`,
  );
  const lamp = world.house.entities.find((e) => e.domain === "light" && e.state?.value === "on");
  assert.ok(lamp);
  world.walks.count = 0;
  world.change(lamp.id, "off");
  source.update(world.hass());
  await flush();
  assert.equal(world.walks.count, 1, "only the attributes of the changed entity were walked");
  const second = last();
  assert.equal(second.revision, first.revision + 1);
  assert.equal(second.entities.get(lamp.id)?.state?.value, "off");
  let changed = 0;
  for (const [id, entity] of second.entities) if (first.entities.get(id) !== entity) changed += 1;
  assert.equal(changed, 1);
  // The maps of the registries are new objects, and hold the same records.
  assert.notEqual(second.areas, first.areas);
  for (const [id, area] of first.areas) assert.equal(second.areas.get(id), area);
  for (const [id, device] of first.devices) assert.equal(second.devices.get(id), device);
  for (const [id, floor] of first.floors) assert.equal(second.floors.get(id), floor);
  source.dispose();
});

test("after a reconnect every state object is new and no entity object changes", async () => {
  const { world, source, last, seen } = await started();
  const first = last();
  const delivered = seen.length;
  source.update(world.hass(false));
  await flush();
  source.update(world.hass(true));
  world.replace();
  world.walks.count = 0;
  source.update(world.hass(true));
  await flush();
  const second = last();
  assert.ok(seen.length > delivered);
  assert.equal(second.freshness, "live");
  assert.equal(second.entities.size, first.entities.size);
  for (const [id, entity] of first.entities) {
    assert.equal(second.entities.get(id), entity, `${id} keeps its object`);
  }
  assert.ok(world.walks.count >= 1900, "the content of each was compared, so each was walked once");
  source.dispose();
});

test("a state that changed during the outage is new, and the rest are the same", async () => {
  const { world, source, last } = await started();
  const first = last();
  const lock = world.house.entities.find((e) => e.domain === "lock" && e.state?.value === "locked");
  assert.ok(lock);
  source.update(world.hass(false));
  world.change(lock.id, "unlocked");
  world.replace();
  source.update(world.hass(true));
  await flush();
  const second = last();
  let changed = 0;
  for (const [id, entity] of second.entities) if (first.entities.get(id) !== entity) changed += 1;
  assert.equal(changed, 1);
  assert.equal(second.entities.get(lock.id)?.state?.value, "unlocked");
  source.dispose();
});

test("speed of the source on the huge house, printed", async () => {
  const { world, source } = await started();
  const lamp = world.house.entities.find((e) => e.domain === "light" && e.state?.value === "on");
  assert.ok(lamp);
  const timeOf = async (prepare: () => Hass) => {
    const hass = prepare();
    const started = performance.now();
    source.update(hass);
    const took = performance.now() - started;
    await flush();
    return took;
  };
  const change: number[] = [];
  const reconnect: number[] = [];
  const unrelated: number[] = [];
  for (let run = 0; run < 15; run += 1) {
    world.walks.count = 0;
    change.push(
      await timeOf(() => {
        world.change(lamp.id, run % 2 === 0 ? "off" : "on");
        return world.hass();
      }),
    );
    unrelated.push(await timeOf(() => ({ ...world.hass(), language: "nl" }) as Hass));
    reconnect.push(
      await timeOf(() => {
        world.replace();
        return world.hass();
      }),
    );
  }
  const middle = (list: number[]) =>
    [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] as number;
  console.log(
    `source speed, huge house: update after one changed state ${middle(change).toFixed(2)} ms, ` +
      `after a change of hass that changes nothing ${middle(unrelated).toFixed(2)} ms, ` +
      `after a reconnect (every state object new) ${middle(reconnect).toFixed(2)} ms (median of 15)`,
  );
  assert.ok(middle(change) < 25, `one change took ${middle(change)} ms`);
  assert.ok(middle(unrelated) < 25, `no change took ${middle(unrelated)} ms`);
  assert.ok(middle(reconnect) < 250, `a reconnect took ${middle(reconnect)} ms`);
  source.dispose();
});
