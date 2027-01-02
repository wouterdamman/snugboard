// Which meters stand for what (docs/contracts/3.3d-energy.md, sections 1 to 3): the energy settings of Home Assistant
// with what a person chose in Snugboard over them, and what follows from their numbers at this moment. Pure.
import type { EnergyMeter, EnergyPrefs } from "../home/energy-prefs.ts";
import { parseDecimal } from "../home/text.ts";
import type { Entity } from "../home/types.ts";
import type { EnergyOptions, SideName } from "./energy-options.ts";

/** A meter and which way it counts. */
export type Term = readonly [id: string, sign: 1 | -1];

export interface Side {
  /** Power with the sign of the contract: from the grid, from the sun, out of the battery, used. */
  readonly power: readonly Term[];
  /** Energy, from and to apart. */
  readonly from: readonly string[];
  readonly to: readonly string[];
}

export interface Battery {
  readonly name: string | null;
  readonly power: readonly Term[];
  readonly level: string | null;
  readonly capacity: number | string | null;
}

export interface Device {
  readonly id: string;
  readonly name: string | null;
  readonly rate: string;
  readonly within: string | null;
}

export interface EnergyPlan extends Readonly<Record<SideName, Side | null>> {
  readonly batteries: readonly Battery[];
  /** The power of the charger, when somebody chose it. */
  readonly car: string | null;
  readonly carApart: boolean;
  readonly devices: readonly Device[];
}

/** One sensor counts both ways. Two: the first is what comes out, the second what goes in. */
const chosen = (ids: readonly string[], turned: boolean): readonly Term[] =>
  ids.map((id, at): Term => [id, (at === 0) === turned ? -1 : 1]);

function sideOf(
  meters: readonly EnergyMeter[],
  ids: readonly string[],
  turned = false,
): Side | null {
  const rates = meters.map(({ rate }) => rate).filter((rate): rate is string => rate !== null);
  const power =
    ids.length > 0
      ? chosen(ids, turned)
      : // A part of the meters is not the whole: then the power is not known at all.
        rates.length === meters.length
        ? rates.map((id): Term => [id, turned ? -1 : 1])
        : [];
  const all = (key: "from" | "to") =>
    meters.reduce<readonly string[]>((list, meter) => [...list, ...meter[key]], []);
  const side = { power, from: all("from"), to: all("to") };
  return side.power.length + side.from.length + side.to.length === 0 ? null : side;
}

export function planOf(prefs: EnergyPrefs, options: EnergyOptions): EnergyPlan {
  const { power, turned } = options;
  const [one] = prefs.battery;
  return {
    grid: sideOf(prefs.grid, power.grid, turned.grid),
    solar: sideOf(prefs.solar, power.solar),
    battery: sideOf(prefs.battery, power.battery, turned.battery),
    home: sideOf(prefs.home, power.home),
    batteries:
      power.battery.length > 0 || one === undefined
        ? power.battery.length > 0 || options.level !== null
          ? [
              {
                name: null,
                power: chosen(power.battery, turned.battery),
                level: options.level ?? one?.level ?? null,
                capacity: one?.capacity ?? null,
              },
            ]
          : []
        : prefs.battery.map(({ name, rate, level, capacity }, at) => ({
            name,
            power: rate === null ? [] : [[rate, turned.battery ? -1 : 1] as const],
            level: (at === 0 ? options.level : null) ?? level,
            capacity,
          })),
    car: options.charger.charger_power,
    carApart: options.carApart,
    devices:
      options.devices?.map((rate) => ({ id: rate, name: null, rate, within: null })) ??
      prefs.devices.reduce<Device[]>(
        (all, { id, name, rate, within }) =>
          rate === null ? all : [...all, { id, name, rate, within }],
        [],
      ),
  };
}

/** What Home Assistant can write after a power, in kW. The capitals count: mW is not MW. */
const KW: Readonly<Record<string, number>> = {
  mW: 1e-6,
  W: 1e-3,
  kW: 1,
  MW: 1e3,
  GW: 1e6,
  TW: 1e9,
  "BTU/h": 0.000293071,
};
const KWH: Readonly<Record<string, number>> = { Wh: 1e-3, kWh: 1, MWh: 1e3 };

function inUnit(
  entity: Entity | undefined,
  units: Readonly<Record<string, number>>,
): number | null {
  const unit = entity?.state?.attributes.get("unit_of_measurement");
  if (typeof unit !== "string" || !Object.prototype.hasOwnProperty.call(units, unit)) return null;
  const value = parseDecimal(entity?.state?.value);
  return value === null ? null : value * (units[unit] as number);
}
/** The power of an entity in kW. Null: it does not report, or not in a unit of power. */
export const kwOf = (entity: Entity | undefined): number | null => inUnit(entity, KW);
export const kwhOf = (entity: Entity | undefined): number | null => inUnit(entity, KWH);
export const isPower = (entity: Entity): boolean => {
  const unit = entity.state?.attributes.get("unit_of_measurement");
  return typeof unit === "string" && Object.prototype.hasOwnProperty.call(KW, unit);
};
export function percentOf(entity: Entity | undefined): number | null {
  const value =
    entity?.state?.attributes.get("unit_of_measurement") === "%"
      ? parseDecimal(entity.state.value)
      : null;
  return value !== null && value >= 0 && value <= 100 ? value : null;
}

/** Meters do not measure at the same moment: so much under nothing is nothing. */
export const SLACK_KW = 0.2;
/** Under this the sun is not worth a bar. */
const SUN_KW = 0.1;

const notBelow = (value: number | null): number | null =>
  value === null || value < -SLACK_KW ? null : Math.max(0, value);

/** The sum of the meters. One that is not known makes the sum not known. */
export function sumOf(terms: readonly Term[], read: (id: string) => number | null): number | null {
  return terms.reduce<number | null>((sum, [id, sign]) => {
    const value = read(id);
    return sum === null || value === null ? null : sum + sign * value;
  }, 0);
}

/** Undefined: this home does not have it. Null: it does not report. All in kW. */
export interface Flow {
  readonly sun: number | null | undefined;
  /** Positive is from the grid. */
  readonly grid: number | null | undefined;
  /** Positive is out of the battery. */
  readonly battery: number | null | undefined;
  /** Without the car, when that is known. */
  readonly house: number | null | undefined;
  readonly car: number | null | undefined;
}

/** The meters that say what the house uses: its own, or all the others together. Null: not with these. */
export function houseTerms(plan: EnergyPlan, kind: "power" | "energy"): readonly Term[] | null {
  const termsOf = ({ power, from, to }: Side): readonly Term[] =>
    kind === "power"
      ? power
      : [...from.map((id): Term => [id, 1]), ...to.map((id): Term => [id, -1])];
  if (plan.home !== null && termsOf(plan.home).length > 0) return termsOf(plan.home);
  if (plan.grid === null) return null;
  const sides = [plan.grid, plan.solar, plan.battery].filter((side): side is Side => side !== null);
  const all = sides.map(termsOf);
  return all.some((terms) => terms.length === 0)
    ? null
    : all.reduce((list, terms) => [...list, ...terms], []);
}

/** Whether the number of the house counts the car, so that it has to be taken off. */
export const countsCar = (plan: EnergyPlan, kind: "power" | "energy"): boolean =>
  !(
    plan.carApart &&
    plan.home !== null &&
    plan.home[kind === "power" ? "power" : "from"].length > 0
  );

/** What goes where, from what `read` gives for a meter: now, or in one part of the last 24 hours. */
export function flowOf(plan: EnergyPlan, read: (id: string) => number | null): Flow {
  const side = (one: Side | null) =>
    one === null || one.power.length === 0 ? undefined : sumOf(one.power, read);
  const sun = side(plan.solar);
  const terms = houseTerms(plan, "power");
  const car = plan.car === null ? undefined : notBelow(read(plan.car));
  const whole = terms === null ? undefined : sumOf(terms, read);
  const less = countsCar(plan, "power") && car !== undefined ? car : 0;
  return {
    sun: sun === undefined ? undefined : notBelow(sun),
    grid: side(plan.grid),
    battery: side(plan.battery),
    house:
      whole === undefined
        ? undefined
        : notBelow(whole === null || less === null ? null : whole - less),
    car,
  };
}

export type ShareName = "house" | "car" | "battery" | "grid";
export interface Share {
  readonly goal: ShareName;
  /** In tenths of a kW: the parts add up to the number of the sun. */
  readonly tenths: number;
}

/**
 * Where the sun goes. What goes to the grid and into the battery is measured. The rest is used here: first the
 * house, then the car, which is our choice. Null: there is too little sun, or something is not known.
 */
export function sharesOf({ sun, grid, battery, house, car }: Flow): readonly Share[] | null {
  if (!sun || sun < SUN_KW || typeof grid !== "number" || typeof house !== "number") return null;
  if (battery === null || car === null) return null;
  const into = Math.min(sun, Math.max(0, -(battery ?? 0)));
  const back = Math.min(sun - into, Math.max(0, -grid));
  const here = sun - into - back;
  const byCar = Math.min(car ?? 0, Math.max(0, here - house));
  // The meters do not agree: no picture is better than a wrong one.
  if (here - byCar - house > SLACK_KW) return null;
  const parts: readonly (readonly [ShareName, number])[] = [
    ["house", here - byCar],
    ["car", byCar],
    ["battery", into],
    ["grid", back],
  ];
  // Rounded together: who lost the most by rounding down gets what is left.
  let left =
    Math.round(sun * 10) - parts.reduce((sum, [, kw]) => sum + Math.floor(kw * 10 + 1e-9), 0);
  const up = new Set(
    parts
      .map(([goal, kw]) => ({ goal, lost: kw * 10 - Math.floor(kw * 10 + 1e-9) }))
      .sort((a, b) => b.lost - a.lost)
      .filter(() => left-- > 0)
      .map(({ goal }) => goal),
  );
  return parts
    .map(([goal, kw]) => ({ goal, tenths: Math.floor(kw * 10 + 1e-9) + (up.has(goal) ? 1 : 0) }))
    .filter(({ tenths }) => tenths > 0);
}

/** Less than this is a battery that does nothing. */
export const AT_REST_KW = 0.05;
const MINUTE = 60_000;

/** When the battery is full at this speed, or null when that is not known or not worth saying. */
export function fullAt(
  now: number | null,
  kw: number | null,
  percent: number | null,
  capacity: number | null,
): number | null {
  if (now === null || kw === null || percent === null || capacity === null || kw > -AT_REST_KW)
    return null;
  const ms = ((capacity * (100 - percent)) / 100 / -kw) * 60 * MINUTE;
  return ms >= 10 * MINUTE && ms <= 12 * 60 * MINUTE ? now + ms : null;
}
