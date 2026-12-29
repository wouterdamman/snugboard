// Where the temperature and the humidity of a room come from (decision 0020), and what the tile says.
import assert from "node:assert/strict";
import { test } from "node:test";
import { summariseRoom } from "../../../src/cards/room-state.ts";
import { buildHome } from "../../../src/data/model.ts";
import { area, entity, snapshotOf } from "./support/snapshots.ts";

type Thing = ReturnType<typeof entity>;
const here = { areaId: "r" };
const sensor = (id: string, value: string, unit = "\u00b0C", options = {}) =>
  entity(
    `sensor.${id}`,
    value,
    { device_class: "temperature", unit_of_measurement: unit },
    { ...here, ...options },
  );
const damp = (id: string, value: string) =>
  entity(`sensor.${id}`, value, { device_class: "humidity", unit_of_measurement: "%" }, here);
const heater = (id: string, current: unknown, state = "heat") =>
  entity(`climate.${id}`, state, { current_temperature: current }, here);

function room(entities: readonly Thing[], named: string | null = null) {
  const snapshot = snapshotOf({ areas: [area("r", { temperatureEntityId: named })], entities });
  const { temperature, humidity } = summariseRoom(snapshot, "r");
  return { temperature, humidity, from: buildHome(snapshot).rooms.get("r")?.temperature.from };
}

const CASES: readonly [string, readonly Thing[], number | null, string | null, string?][] = [
  ["nothing", [], null, null],
  ["one sensor", [sensor("a", "21")], 21, "only"],
  ["two sensors", [sensor("a", "21"), sensor("b", "20")], null, null],
  ["two sensors, one silent", [sensor("a", "21"), sensor("b", "unavailable")], null, null],
  [
    "a sensor without any state",
    [sensor("a", "21"), sensor("b", "", "", { noState: true })],
    null,
    null,
  ],
  [
    "a hidden second one",
    [sensor("a", "21"), sensor("b", "5", "\u00b0C", { hidden: true })],
    21,
    "only",
  ],
  [
    "a diagnostic second one",
    [sensor("a", "21"), sensor("b", "60", "\u00b0C", { category: "diagnostic" })],
    21,
    "only",
  ],
  ["only a fridge", [sensor("a", "6")], null, "only"],
  ["only a freezer", [sensor("a", "-18")], null, "only"],
  ["only an oven", [sensor("a", "180")], null, "only"],
  ["Fahrenheit", [sensor("a", "70", "\u00b0F")], 70, "only"],
  ["a fridge in Fahrenheit", [sensor("a", "39", "\u00b0F")], null, "only"],
  ["kelvin", [sensor("a", "293", "K")], 293, "only"],
  ["a thermostat before a fridge", [heater("h", 20.5), sensor("a", "6")], 20.5, "thermostat"],
  [
    "a thermostat before two sensors",
    [heater("h", 20.5), sensor("a", "6"), sensor("b", "7")],
    20.5,
    "thermostat",
  ],
  ["two thermostats", [heater("h", 20), heater("i", 21), sensor("a", "21")], null, null],
  ["a thermostat without a number", [heater("h", "warm"), sensor("a", "21")], null, "thermostat"],
  ["a silent thermostat", [heater("h", 20, "unavailable"), sensor("a", "21")], null, "thermostat"],
  ["a named sensor wins", [heater("h", 20), sensor("a", "6")], 6, "named", "sensor.a"],
  ["a named one that is gone", [heater("h", 20), sensor("a", "21")], null, null, "sensor.gone"],
  [
    "a named one that is silent",
    [heater("h", 20), sensor("a", "unavailable")],
    null,
    "named",
    "sensor.a",
  ],
];

for (const [name, things, value, from, named] of CASES) {
  test(`the temperature of a room with ${name}`, () => {
    const got = room(things, named ?? null);
    assert.equal(got.temperature, value);
    assert.equal(got.from, from);
  });
}

test("a thermostat is judged in the unit of Home Assistant", () => {
  const read = (current: number, temperatureUnit?: unknown) =>
    summariseRoom(
      { ...snapshotOf({ areas: [area("r")], entities: [heater("h", current)] }), temperatureUnit },
      "r",
    ).temperature;
  assert.equal(read(70, "\u00b0F"), 70);
  assert.equal(read(39, "\u00b0F"), null);
  assert.equal(read(20.5, "\u00b0C"), 20.5);
  assert.equal(read(70, "\u00b0C"), null);
  assert.equal(read(6), null);
});

test("only a value in kelvin says so", () => {
  const kelvin = (unit: string) =>
    summariseRoom(snapshotOf({ areas: [area("r")], entities: [sensor("a", "293", unit)] }), "r")
      .kelvin;
  assert.equal(kelvin("K"), true);
  assert.equal(kelvin("\u00b0F"), false);
});

test("humidity comes from the only sensor, and never from two", () => {
  assert.equal(room([damp("a", "50"), heater("h", 20)]).humidity, 50);
  assert.equal(room([damp("a", "50"), damp("b", "51")]).humidity, null);
});
