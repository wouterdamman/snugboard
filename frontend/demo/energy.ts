// The demo with energy (docs/contracts/3.3d-energy.md): invented meters in any house, one variant for each kind of home
// of section 4 of the contract. It is early afternoon here, so the sun shines. Fetched only when the address asks
// for it. The numbers now and the lines of the last day come from the same curves, so they agree.
import type { Entity } from "../src/home/types.ts";
import { FAMILY_MODULES } from "./houses/family.ts";
import type { DemoEnergy, DemoHouse, DemoSettings } from "./types.ts";

type Layer = Record<string, unknown>;
type Curve = (at: number) => number;

const HOUR = 3_600_000;
/** Seven hours ahead of London: the demo starts at 13:00. */
const ZONE = "Asia/Bangkok";
const AHEAD = 7 * HOUR;
const EARLIER = Date.UTC(2026, 11, 29, 5);

/** The kW at each hour of the day, with a straight line between two hours. */
const curve =
  (hours: readonly number[]): Curve =>
  (at) => {
    const hour = ((at + AHEAD) / HOUR) % 24;
    const from = hours[Math.floor(hour)] ?? 0;
    return from + ((hours[Math.ceil(hour) % 24] ?? 0) - from) * (hour % 1);
  };
const sun = curve([
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0.6, 1.6, 2.6, 3.3, 3.2, 2.9, 2, 0.9, 0.2, 0, 0, 0, 0, 0, 0,
]);
const house = curve([
  0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.5, 1.2, 1.5, 0.8, 0.6, 0.7, 1.1, 0.8, 0.8, 0.7, 0.9, 1.8, 2.9,
  2.1, 1.4, 1.1, 0.8, 0.5,
]);
const car = curve([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1.2, 1.4, 1.4, 1.4, 0, 0, 0, 0, 0, 0, 2, 2, 0]);
/** Positive is out of the battery. */
const battery = curve([
  0, 0, 0, 0, 0, 0, 0.4, 0.6, 0.5, 0, -0.5, -0.6, -0.5, -0.4, -0.6, -0.6, 0, 0.8, 1.2, 1, 0.8, 0.5,
  0.3, 0,
]);

/** What the home of a variant has. */
interface Has {
  readonly sun?: boolean;
  readonly battery?: boolean;
  readonly car?: boolean;
  readonly devices?: boolean;
  /** The meters have no power sensor. */
  readonly onlyEnergy?: boolean;
  /** Nobody set up energy in Home Assistant: a person chose the sensors here, and the grid counts the other way. */
  readonly own?: boolean;
  /** Some of it does not report. */
  readonly silent?: boolean;
}
const ALL: Has = { sun: true, battery: true, car: true, devices: true };
export const VARIANTS: Readonly<Partial<Record<DemoSettings, Has>>> = {
  energy: ALL,
  "energy-grid": {},
  "energy-meters": { sun: true, onlyEnergy: true },
  "energy-sun": { sun: true, devices: true },
  "energy-battery": { battery: true },
  "energy-own": { ...ALL, own: true },
  "energy-silent": { ...ALL, silent: true },
};

const id = (key: string) => `sensor.demo_e_${key}`;
const WORDS = {
  en: {
    grid: "Power of the grid",
    sun: "Power of the solar panels",
    battery: "Power of the battery",
    level: "Battery level",
    car: "Power of the charger",
    carLevel: "Level of the car",
    state: "Charger",
    charging: "The car charges",
    mode: "How it charges",
    modes: ["Off", "Smart", "Fast"],
    limit: "Charge to",
    dish: "Dishwasher",
    fridge: "Refrigerator",
    oven: "Oven",
  },
  nl: {
    grid: "Vermogen van het net",
    sun: "Vermogen van de zonnepanelen",
    battery: "Vermogen van de accu",
    level: "Lading van de accu",
    car: "Vermogen van de laadpaal",
    carLevel: "Lading van de auto",
    state: "Laadpaal",
    charging: "Auto laadt",
    mode: "Hoe hij laadt",
    modes: ["Uit", "Slim", "Snel"],
    limit: "Laden tot",
    dish: "Vaatwasser",
    fridge: "Koelkast",
    oven: "Oven",
  },
};

const thing = (key: string, name: string, value: string, attributes: Layer): Entity => ({
  id: key,
  domain: key.split(".")[0] ?? "",
  name,
  deviceId: null,
  areaId: null,
  hidden: false,
  category: null,
  registered: true,
  iconName: null,
  state: {
    value,
    availability: value === "unavailable" ? value : "available",
    attributes: new Map(Object.entries(attributes)),
    lastChanged: EARLIER,
  },
});

export function withEnergy(from: DemoHouse, start: number, settings: DemoSettings): DemoHouse {
  const has = VARIANTS[settings];
  // "energy-none": the page is on, and there is nothing to measure.
  if (has === undefined) return from;
  const t = WORDS[from.id === "family" ? "nl" : "en"];
  const grid: Curve = (at) =>
    house(at) + (has.car ? car(at) : 0) - (has.sun ? sun(at) : 0) - (has.battery ? battery(at) : 0);
  const away = has.silent ? "unavailable" : null;
  const turn = has.own ? -1 : 1;
  const power = (key: string, name: string, kw: number, gone = false, unit = "W") =>
    thing(
      id(key),
      name,
      gone && away
        ? away
        : String(Math.round(unit === "W" ? kw * 1000 : kw * 100) / (unit === "W" ? 1 : 100)),
      {
        device_class: "power",
        unit_of_measurement: unit,
        state_class: "measurement",
      },
    );
  const percent = (key: string, name: string, value: string) =>
    thing(id(key), name, value, { device_class: "battery", unit_of_measurement: "%" });
  const entities: Entity[] = has.onlyEnergy ? [] : [power("grid", t.grid, grid(start) * turn)];
  // In kW and not in W: the units of a home differ.
  if (has.sun && !has.onlyEnergy) entities.push(power("sun", t.sun, sun(start), true, "kW"));
  if (has.battery)
    entities.push(
      power("battery", t.battery, battery(start)),
      percent("battery_level", t.level, away ?? "68"),
    );
  if (has.car)
    entities.push(
      power("car", t.car, car(start)),
      percent("car_level", t.carLevel, away ?? "54"),
      thing(id("car_state"), t.state, t.charging, { device_class: "enum" }),
      thing("select.demo_e_mode", t.mode, t.modes[1] ?? "", { options: t.modes }),
      thing("number.demo_e_limit", t.limit, "80", {
        min: 50,
        max: 100,
        step: 5,
        unit_of_measurement: "%",
      }),
    );
  if (has.devices)
    entities.push(
      power("dish", t.dish, 0.41),
      power("fridge", t.fridge, 0.085),
      power("oven", t.oven, 0),
    );
  const rate = (key: string) => (has.onlyEnergy ? {} : { stat_rate: id(key) });
  const plus =
    (one: Curve): Curve =>
    (at) =>
      Math.max(0, one(at));
  const minus =
    (one: Curve): Curve =>
    (at) =>
      Math.max(0, -one(at));
  const curves = new Map<string, Curve>([
    [id("grid"), (at) => grid(at) * turn],
    [id("sun"), sun],
    [id("battery"), battery],
    [id("car"), car],
    ["demo:from_grid", plus(grid)],
    ["demo:to_grid", minus(grid)],
    ["demo:sun", sun],
    ["demo:from_battery", plus(battery)],
    ["demo:to_battery", minus(battery)],
  ]);
  const device = (key: string) => ({ stat_consumption: `demo:${key}`, stat_rate: id(key) });
  const energy: DemoEnergy = {
    prefs: has.own
      ? null
      : {
          energy_sources: [
            {
              type: "grid",
              stat_energy_from: "demo:from_grid",
              stat_energy_to: has.sun || has.battery ? "demo:to_grid" : null,
              ...rate("grid"),
            },
            ...(has.sun ? [{ type: "solar", stat_energy_from: "demo:sun", ...rate("sun") }] : []),
            ...(has.battery
              ? [
                  {
                    type: "battery",
                    stat_energy_from: "demo:from_battery",
                    stat_energy_to: "demo:to_battery",
                    ...rate("battery"),
                    stat_soc: id("battery_level"),
                    capacity: 5,
                  },
                ]
              : []),
          ],
          device_consumption: has.devices ? ["dish", "fridge", "oven"].map(device) : [],
        },
    kw: (meter, at) => curves.get(meter)?.(at) ?? null,
  };
  const room = (from.areas.find(({ id }) => id === "garage") ?? from.areas[0])?.id ?? null;
  return {
    ...from,
    timeZone: ZONE,
    energy,
    entities: [...from.entities, ...entities.map((one) => ({ ...one, areaId: room }))],
  };
}

export function energyFor(from: DemoHouse, settings: DemoSettings): Layer {
  const has = VARIANTS[settings] ?? {};
  const charger = has.car && {
    charger_power: id("car"),
    charger_car: id("car_level"),
    charger_state: id("car_state"),
    charger_mode: "select.demo_e_mode",
    charger_limit: "number.demo_e_limit",
  };
  const own = has.own && {
    grid: [id("grid")],
    grid_turned: true,
    solar: [id("sun")],
    battery: [id("battery")],
    battery_level: id("battery_level"),
    devices: [id("dish"), id("fridge")],
  };
  return {
    modules: {
      ...(from.id === "family" ? FAMILY_MODULES : { media: { on: true } }),
      energy: { on: true, ...charger, ...own },
    },
  };
}

/** What Home Assistant answers to the three questions (src/home/energy.ts). */
export function answerEnergy(
  energy: DemoEnergy | undefined,
  message: Readonly<Record<string, unknown>>,
  now: number,
): unknown {
  if (message.type === "energy/get_prefs") {
    if (!energy?.prefs) throw { code: "not_found", message: "No prefs" };
    return energy.prefs;
  }
  const kw = (meter: unknown, at: number) => energy?.kw(String(meter), at) ?? null;
  const MINUTES = HOUR / 12;
  /** The kWh of a period, in steps of five minutes. */
  const kwh = (meter: unknown, from: number, to: number) => {
    let sum = 0;
    for (let at = from; at < to; at += MINUTES) sum += (kw(meter, at) ?? 0) / 12;
    return sum;
  };
  if (message.type === "recorder/statistic_during_period") {
    const midnight = Math.floor((now + AHEAD) / (24 * HOUR)) * 24 * HOUR - AHEAD;
    const { statistic_id: meter } = message;
    return { change: kw(meter, now) === null ? null : kwh(meter, midnight, now) };
  }
  const hourly = message.period === "hour";
  const step = hourly ? HOUR : MINUTES;
  const start = Math.ceil(Date.parse(String(message.start_time)) / step) * step;
  // Home Assistant has the last minutes a little later.
  const end = Math.min(now - MINUTES, Date.parse(String(message.end_time)));
  return Object.assign(
    {},
    ...(message.statistic_ids as string[])
      .filter((meter) => kw(meter, now) !== null)
      .map((meter) => ({
        [meter]: Array.from({ length: Math.max(0, Math.floor((end - start) / step)) }, (_, at) => {
          const from = start + at * step;
          return hourly
            ? { start: from, end: from + step, change: kwh(meter, from, from + step) }
            : { start: from, end: from + step, mean: kw(meter, from) };
        }),
      })),
  );
}
