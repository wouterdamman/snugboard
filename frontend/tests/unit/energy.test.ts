// The numbers of the Energy page (docs/contracts/3.3d-energy.md): signs, units, sums that add up, and hostile input.
import assert from "node:assert/strict";
import { test } from "node:test";
import { answerEnergy, VARIANTS, withEnergy } from "../../demo/energy.ts";
import { createFamilyHouse } from "../../demo/houses/family.ts";
import type { DemoSettings } from "../../demo/types.ts";
import { mergeSettings } from "../../src/data/settings.ts";
import { energyRoute, MAX_ASKED } from "../../src/home/energy.ts";
import { NO_PREFS, readPrefs } from "../../src/home/energy-prefs.ts";
import type { Entity } from "../../src/home/types.ts";
import { dayOf, dayPlan, highest, startOf, topOf } from "../../src/modules/energy-day.ts";
import { energyOptions } from "../../src/modules/energy-options.ts";
import {
  flowOf,
  fullAt,
  kwhOf,
  kwOf,
  percentOf,
  planOf,
  sharesOf,
} from "../../src/modules/energy-plan.ts";
import { powerIn } from "../../src/modules/energy-text.ts";

const options = (energy: unknown = {}) => energyOptions([{ energy }]);
const reading = (values: Readonly<Record<string, number>>) => (id: string) => values[id] ?? null;
const PREFS = readPrefs({
  energy_sources: [
    { type: "grid", stat_energy_from: "x:in", stat_energy_to: "x:out", stat_rate: "sensor.grid" },
    { type: "solar", stat_energy_from: "x:sun", stat_rate: "sensor.sun" },
    {
      type: "battery",
      stat_energy_from: "x:bat_out",
      stat_energy_to: "x:bat_in",
      stat_rate: "sensor.bat",
    },
  ],
});
const near = (a: number | null | undefined, b: number) =>
  assert.ok(typeof a === "number" && Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
const entity = (value: string, unit: unknown): Entity =>
  ({
    id: "sensor.a",
    state: { value, attributes: new Map([["unit_of_measurement", unit]]) },
  }) as unknown as Entity;

test("what comes in goes out: grid, sun and battery are the house and the car, for every mix", () => {
  const plan = planOf(PREFS, options({ charger_power: "sensor.car" }));
  const bare = planOf(PREFS, options());
  for (const sun of [0, 0.05, 0.37, 1.24, 3.2])
    for (const battery of [-1.13, -0.4, 0, 0.66])
      for (const house of [0.3, 0.84, 2.15])
        for (const car of [0, 1.38, 7.36]) {
          const grid = house + car - sun - battery;
          const read = reading({
            "sensor.grid": grid,
            "sensor.sun": sun,
            "sensor.bat": battery,
            "sensor.car": car,
          });
          const flow = flowOf(plan, read);
          near(flow.house, house);
          near(flow.car, car);
          // Without a charger the same meters say the house as a whole.
          near(flowOf(bare, read).house, house + car);
          const shares = sharesOf(flow);
          if (sun < 0.1) {
            assert.equal(shares, null);
            continue;
          }
          assert.ok(shares !== null);
          assert.equal(
            shares.reduce((sum, { tenths }) => sum + tenths, 0),
            Math.round(sun * 10),
            "the parts are the sun",
          );
          const part = (name: string) =>
            (shares.find(({ goal }) => goal === name)?.tenths ?? 0) / 10;
          // No part is more than what it used, within the rounding.
          assert.ok(part("house") <= house + 0.1 && part("car") <= car + 0.1);
          assert.ok(part("grid") <= Math.max(0, -grid) + 0.1);
          // First the house, then the car.
          if (part("car") > 0) assert.ok(part("house") >= house - 0.1);
        }
});

test("a meter of the house counts the car, unless somebody said that it does not", () => {
  const read = reading({ "sensor.house": 2.2, "sensor.car": 1.4, "sensor.grid": 9 });
  const own = { home: ["sensor.house"], charger_power: "sensor.car" };
  near(flowOf(planOf(PREFS, options(own)), read).house, 0.8);
  near(flowOf(planOf(PREFS, options({ ...own, car_apart: true })), read).house, 2.2);
  // Without a meter of the house the switch says nothing: the sum always has the car in it.
  const sum = planOf(
    readPrefs({ energy_sources: [{ type: "grid", stat_rate: "sensor.grid" }] }),
    options({ charger_power: "sensor.car", car_apart: true }),
  );
  near(flowOf(sum, read).house, 7.6);
});

test("one that does not report makes the house not known, and never larger or smaller", () => {
  const plan = planOf(PREFS, options({ charger_power: "sensor.car" }));
  const all = { "sensor.grid": 1, "sensor.sun": 2, "sensor.bat": 0, "sensor.car": 1 };
  near(flowOf(plan, reading(all)).house, 2);
  for (const silent of Object.keys(all)) {
    const flow = flowOf(
      plan,
      reading(Object.fromEntries(Object.entries(all).filter(([id]) => id !== silent))),
    );
    assert.equal(flow.house, null, silent);
    assert.equal(sharesOf(flow), null, silent);
  }
});

test("a little under nothing is nothing, and more is not known", () => {
  const plan = planOf(PREFS, options());
  const house = (grid: number) =>
    flowOf(plan, reading({ "sensor.grid": grid, "sensor.sun": 1, "sensor.bat": 0 })).house;
  assert.equal(house(-1.15), 0);
  assert.equal(house(-1.3), null);
  assert.equal(flowOf(plan, reading({ "sensor.sun": -0.01 })).sun, 0);
});

test("turned round, two sensors, and more meters of one kind", () => {
  const grid = (energy: unknown, values: Record<string, number>, prefs = NO_PREFS) =>
    flowOf(planOf(prefs, options(energy)), reading(values)).grid;
  near(grid({ grid: ["a"] }, { a: 2 }), 2);
  near(grid({ grid: ["a"], grid_turned: true }, { a: 2 }), -2);
  near(grid({ grid: ["a", "b"] }, { a: 2, b: 0.5 }), 1.5);
  near(grid({ grid: ["a", "b"], grid_turned: true }, { a: 2, b: 0.5 }), -1.5);
  // Also for the sensor of Home Assistant.
  near(grid({ grid_turned: true }, { "sensor.grid": 3 }, PREFS), -3);
  const two = readPrefs({
    energy_sources: [
      { type: "grid", stat_rate: "sensor.one" },
      { type: "grid", stat_rate: "sensor.two" },
    ],
  });
  near(grid({}, { "sensor.one": 1, "sensor.two": 2 }, two), 3);
  // Half of the meters is not the whole.
  const half = readPrefs({
    energy_sources: [
      { type: "grid", stat_rate: "sensor.one" },
      { type: "grid", stat_energy_from: "x:two" },
    ],
  });
  assert.equal(grid({}, { "sensor.one": 1 }, half), undefined);
});

test("a battery with its energy per direction, as in 2026.12", () => {
  const [battery] = readPrefs({
    energy_sources: [
      {
        type: "battery",
        stat_energy_from: null,
        stat_energy_to: null,
        stat_energy_from_grid: "x:a",
        stat_energy_from_solar: "x:b",
        stat_energy_to_home: "x:c",
        stat_energy_to_grid: "x:d",
      },
    ],
  }).battery;
  assert.deepEqual(battery?.from, ["x:c", "x:d"]);
  assert.deepEqual(battery?.to, ["x:a", "x:b"]);
});

test("units are read, and a number without one is not known", () => {
  near(kwOf(entity("410", "W")), 0.41);
  near(kwOf(entity("3.2", "kW")), 3.2);
  near(kwOf(entity("0.002", "MW")), 2);
  near(kwOf(entity("5", "mW")), 0.000005);
  near(kwhOf(entity("4800", "Wh")), 4.8);
  for (const unit of [undefined, null, "kWh", "%", "watt", "constructor", "__proto__", 1])
    assert.equal(kwOf(entity("3", unit)), null, String(unit));
  for (const value of ["unavailable", "unknown", "", "NaN", "Infinity", "0x10", "1,5"])
    assert.equal(kwOf(entity(value, "kW")), null, value);
  assert.equal(percentOf(entity("101", "%")), null);
  assert.equal(percentOf(entity("68", "%")), 68);
  assert.equal(percentOf(entity("68", "kWh")), null);
});

test("small powers are in whole watts, and never become a wrong kW", () => {
  assert.equal(powerIn("nl", 0.085), "85\u00a0W");
  assert.equal(powerIn("nl", 0.41), "0,4\u00a0kW");
  assert.equal(powerIn("en", 3.24), "3.2\u00a0kW");
  assert.equal(powerIn("en", 0), "0\u00a0W");
});

test("a battery is full only when that can be known", () => {
  const at = 1_000_000;
  const hour = 3_600_000;
  assert.equal(fullAt(at, -1, 50, 10), at + 5 * hour);
  for (const [now, kw, percent, capacity] of [
    [null, -1, 50, 10],
    [at, 1, 50, 10],
    [at, -0.01, 50, 10],
    [at, -1, 99, 10],
    [at, -1, 0, 100],
    [at, null, 50, 10],
    [at, -1, null, 10],
    [at, -1, 50, null],
  ] as const)
    assert.equal(fullAt(now, kw, percent, capacity), null);
});

test("hostile settings of Home Assistant and of Snugboard are as if they were not there", () => {
  for (const hostile of [
    null,
    "x",
    [],
    { energy_sources: {} },
    { energy_sources: [null, 4, { type: "grid" }, { type: "gas", stat_energy_from: "x:gas" }] },
    { energy_sources: [{ type: "solar", stat_energy_from: { a: 1 }, stat_rate: 5 }] },
    { energy_sources: [{ type: "grid", stat_energy_from: "x".repeat(10_000) }] },
    { device_consumption: [{ stat_consumption: [] }, "x"] },
  ]) {
    const plan = planOf(readPrefs(hostile), options());
    assert.equal(plan.grid ?? plan.solar ?? plan.battery ?? plan.home, null);
    assert.equal(plan.devices.length, 0);
    assert.equal(dayPlan(plan), null);
  }
  const strange = options({
    grid: ["a", 4, null, "b", "c"],
    grid_turned: "yes",
    battery: "sensor.a",
    charger_mode: "script.open_the_gate",
    charger_limit: "input_number.limit",
    devices: [],
  });
  assert.deepEqual(strange.power.grid, ["a", "b"]);
  assert.equal(strange.turned.grid, false);
  assert.deepEqual(strange.power.battery, []);
  assert.equal(strange.charger.charger_mode, null, "only what chooses can be the mode");
  assert.equal(strange.charger.charger_limit, "input_number.limit");
  assert.equal(strange.devices, null);
});

test("what operates the charger is a control only while Energy is on", () => {
  const energy = { charger_mode: "select.mode", charger_limit: "number.limit" };
  const controls = (on: boolean) =>
    Array.from(mergeSettings({ modules: { energy: { ...energy, on } } }).controls).filter(Boolean);
  assert.deepEqual(controls(true), ["select.mode", "number.limit"]);
  assert.deepEqual(controls(false), []);
});

test("only meters of the settings and entities of this home are asked", async () => {
  const sent: string[] = [];
  const route = energyRoute(
    async (message) => {
      sent.push(message.type);
      return message.type === "energy/get_prefs"
        ? { energy_sources: [{ type: "grid", stat_energy_from: "x:in" }] }
        : { change: 4 };
    },
    (id) => id === "sensor.here",
  );
  await assert.rejects(route.today(["x:in"]), "before the settings were read");
  await route.settings();
  assert.deepEqual(Array.from(await route.today(["x:in", "sensor.here"])), [
    ["x:in", 4],
    ["sensor.here", 4],
  ]);
  const before = sent.length;
  await assert.rejects(route.today(["sensor.other"]));
  await assert.rejects(route.line(["x:other"], 0, 1, true));
  await assert.rejects(
    route.today(Array.from({ length: MAX_ASKED + 1 }, (_, at) => `sensor.${at}`)),
  );
  assert.equal(sent.length, before, "nothing was sent");
  assert.deepEqual(
    new Set(sent),
    new Set(["energy/get_prefs", "recorder/statistic_during_period"]),
  );
});

test("nobody set up energy: no meters. Another error stays an error", async () => {
  const failing = (code: string) =>
    energyRoute(
      () => Promise.reject({ code }),
      () => true,
    ).settings();
  assert.deepEqual(await failing("not_found"), NO_PREFS);
  await assert.rejects(failing("unknown_command"));
});

const MINUTE = 60_000;
const START = Date.UTC(2026, 11, 29, 6);
async function demoDay(settings: DemoSettings, charger: unknown) {
  const house = withEnergy(createFamilyHouse(), START, settings);
  const route = energyRoute(
    async (message) => answerEnergy(house.energy, message, START),
    () => true,
  );
  const plan = planOf(await route.settings(), options(charger));
  const day = dayPlan(plan);
  assert.ok(day !== null);
  const rows = await route.line(day.ids, startOf(START, day), START, day.power);
  return { plan, day, rows, drawn: dayOf(plan, day, rows, START) };
}

test("the line of the day is the same house as the number: without the car", async () => {
  const charger = { charger_power: "sensor.demo_e_car" };
  const { plan, day, rows, drawn } = await demoDay("energy", charger);
  assert.equal(day.power, true);
  assert.equal(drawn.withCar, false);
  // The evening peak of the house in the demo is 2.9 kW.
  const top = highest(drawn.spots, "house");
  assert.ok(top !== null && top.kw > 2.6 && top.kw < 3, String(top?.kw));
  // No history of the charger: the house is with the car, and says so.
  const without = new Map(Array.from(rows).filter(([id]) => id !== "sensor.demo_e_car"));
  const named = dayOf(plan, day, without, START);
  assert.equal(named.withCar, true);
  const at = drawn.spots.findIndex(({ at }) => at >= START - 15.5 * 60 * MINUTE);
  near(
    (named.spots[at]?.house ?? 0) - (drawn.spots[at]?.house ?? 0),
    // The charger had 2 kW at ten in the evening.
    2,
  );
});

test("a gap of the charger is a gap in the house, and not a jump", async () => {
  const { plan, day, rows } = await demoDay("energy", { charger_power: "sensor.demo_e_car" });
  const from = startOf(START, day) + 3 * 60 * MINUTE;
  const gap = new Map(
    Array.from(rows, ([id, all]) => [
      id,
      id === "sensor.demo_e_car"
        ? all.filter(({ at }) => at < from || at >= from + 60 * MINUTE)
        : all,
    ]),
  );
  const { spots } = dayOf(plan, day, gap, START);
  const houses = spots.filter(({ at }) => at >= from && at < from + 60 * MINUTE);
  assert.equal(houses.length, 4);
  assert.ok(houses.every(({ house }) => house === null));
  assert.ok(houses.every(({ sun }) => typeof sun === "number"));
});

test("only meters: a line per hour, which is the same house", async () => {
  const { day, drawn } = await demoDay("energy-meters", {});
  assert.equal(day.power, false);
  assert.equal(drawn.step, 60 * MINUTE);
  const top = highest(drawn.spots, "house");
  assert.ok(top !== null && top.kw > 2 && top.kw < 3);
});

test("every house of the demo has a day, and the axis is above it", async () => {
  for (const settings of Object.keys(VARIANTS) as DemoSettings[]) {
    if (settings === "energy-own") continue;
    const { drawn } = await demoDay(settings, {});
    const top = topOf(drawn.spots);
    assert.ok(
      drawn.spots.every(({ sun, house }) => (sun ?? 0) <= top && (house ?? 0) <= top),
      settings,
    );
  }
  for (const [most, top] of [
    [0, 0.2],
    [0.9, 1],
    [1.1, 2],
    [3.3, 4],
    [5, 6],
    [9, 10],
    [11, 20],
  ] as const)
    near(topOf([{ at: 0, sun: most, house: null }]), top);
});

test("a day of 23 or 25 hours is still the last 24 hours", () => {
  // The line counts in milliseconds, so the clock that changes moves only the words under it.
  for (const now of [Date.UTC(2026, 2, 29, 12, 7), Date.UTC(2026, 9, 25, 12, 7)]) {
    const day = { power: true, ids: ["a"], step: 15 * MINUTE };
    const { spots, start } = dayOf(planOf(PREFS, options()), day, new Map(), now);
    assert.equal(spots.length, 96);
    assert.ok(now - start <= 24 * 60 * MINUTE && now - start > 23.7 * 60 * MINUTE);
  }
});
