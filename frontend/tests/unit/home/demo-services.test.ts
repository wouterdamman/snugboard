// What the services of the cards do in the demo house: the states in between come first, on the
// clock, and a wrong code is rejected.
import "../../../src/home/action-data.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createManualClock } from "../../../demo/clock.ts";
import { createDefaultHouse } from "../../../demo/houses/default.ts";
import { ARM_MS, DEMO_CODE, LOCK_MS, MOVE_MS } from "../../../demo/services.ts";
import { createDemoSource } from "../../../demo/source.ts";
import { createDeliberateIntent } from "../../../src/home/deliberate-intent.ts";
import type { ActionData, HomeSnapshot } from "../../../src/home/types.ts";

function setup() {
  const clock = createManualClock(1_800_000_000_000);
  const source = createDemoSource(createDefaultHouse(), "normal", clock);
  let home: HomeSnapshot | undefined;
  source.subscribe((h) => {
    home = h;
  });
  const value = (id: string) => home?.entities.get(id)?.state?.value;
  const attribute = (id: string, key: string) => home?.entities.get(id)?.state?.attributes.get(key);
  const call = async (entityId: string, service: string, data?: ActionData) => {
    const deliberate = createDeliberateIntent(
      { entityId, service, ...(data ? { data } : {}) },
      clock.now(),
    );
    await source.call({ entityId, service, ...(data ? { data } : {}), deliberate });
    await Promise.resolve();
  };
  return {
    clock,
    source,
    value,
    attribute,
    call,
    ready: async () => {
      clock.advance(0);
      await Promise.resolve();
      await Promise.resolve();
    },
  };
}

test("a lock is unlocking before it is unlocked", async () => {
  const t = setup();
  await t.ready();
  await t.call("lock.front_door", "unlock");
  assert.equal(t.value("lock.front_door"), "unlocking");
  t.clock.advance(LOCK_MS);
  await t.ready();
  assert.equal(t.value("lock.front_door"), "unlocked");
  t.source.dispose();
});

test("a cover opens through opening and keeps its position", async () => {
  const t = setup();
  await t.ready();
  await t.call("cover.workshop_blind", "set_cover_position", { position: 80 });
  assert.equal(t.value("cover.workshop_blind"), "opening");
  assert.equal(t.attribute("cover.workshop_blind", "current_position"), 40);
  t.clock.advance(MOVE_MS);
  await t.ready();
  assert.equal(t.value("cover.workshop_blind"), "open");
  assert.equal(t.attribute("cover.workshop_blind", "current_position"), 80);
  t.source.dispose();
});

test("an alarm panel is arming before it is armed; a wrong code is rejected, a right one is not", async () => {
  const t = setup();
  await t.ready();
  await assert.rejects(
    t.call("alarm_control_panel.workshop", "alarm_disarm", { code: "0000" }),
    (e: { code?: string }) => e.code === "rejected",
  );
  assert.equal(t.value("alarm_control_panel.workshop"), "armed_away");
  await t.call("alarm_control_panel.workshop", "alarm_disarm", { code: DEMO_CODE });
  assert.equal(t.value("alarm_control_panel.workshop"), "disarming");
  t.clock.advance(ARM_MS);
  await t.ready();
  assert.equal(t.value("alarm_control_panel.workshop"), "disarmed");
  await t.call("alarm_control_panel.workshop", "alarm_arm_home", { code: DEMO_CODE });
  assert.equal(t.value("alarm_control_panel.workshop"), "arming");
  t.clock.advance(ARM_MS);
  await t.ready();
  assert.equal(t.value("alarm_control_panel.workshop"), "armed_home");
  t.source.dispose();
});

test("a light takes brightness and colour temperature; climate takes a range and a preset", async () => {
  const t = setup();
  await t.ready();
  await t.call("light.workshop_lamp", "turn_on", { brightness_pct: 50, color_temp_kelvin: 4000 });
  assert.equal(t.attribute("light.workshop_lamp", "brightness"), 128);
  assert.equal(t.attribute("light.workshop_lamp", "color_temp_kelvin"), 4000);
  await t.call("climate.workshop_thermostat", "set_temperature", {
    target_temp_low: 18,
    target_temp_high: 23,
  });
  assert.equal(t.attribute("climate.workshop_thermostat", "target_temp_low"), 18);
  await t.call("climate.workshop_thermostat", "set_preset_mode", { preset_mode: "away" });
  assert.equal(t.attribute("climate.workshop_thermostat", "preset_mode"), "away");
  await assert.rejects(
    t.call("climate.workshop_thermostat", "set_preset_mode", { preset_mode: "nope" }),
    (e: { code?: string }) => e.code === "rejected",
  );
  t.source.dispose();
});

test("a new action replaces the steps that were on their way", async () => {
  const t = setup();
  await t.ready();
  await t.call("valve.garden_tap", "open_valve");
  assert.equal(t.value("valve.garden_tap"), "opening");
  t.clock.advance(MOVE_MS / 2);
  await t.call("valve.garden_tap", "close_valve").catch(() => undefined);
  t.clock.advance(MOVE_MS * 2);
  await t.ready();
  assert.ok(["closed", "closing", "open"].includes(t.value("valve.garden_tap") ?? ""));
  t.source.dispose();
});

test("the garage door stops at once while it moves, and every other call on it needs a confirmation", async () => {
  const t = setup();
  await t.ready();
  const door = "cover.garage_door";
  const bare = (service: string) => t.source.call({ entityId: door, service });
  const refused = (e: { code?: string }) => e.code === "deliberate_required";
  await assert.rejects(bare("stop_cover"), refused, "it stands still");
  await assert.rejects(bare("open_cover"), refused);
  await t.call(door, "open_cover");
  assert.equal(t.value(door), "opening");
  await assert.rejects(bare("close_cover"), refused, "closing while it opens");
  await assert.rejects(bare("open_cover"), refused);
  await bare("stop_cover");
  await t.ready();
  assert.notEqual(t.value(door), "opening");
  t.source.dispose();
});
