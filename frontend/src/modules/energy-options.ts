// What somebody chose for the Energy page (docs/contracts/3.3d-energy.md, section 2). Pure. The layers are hostile, as
// in options.ts: what has the wrong type is as if it was not there.
import { own } from "./options.ts";

/** What can be chosen in place of what the energy settings of Home Assistant say. */
export const SIDES = ["grid", "solar", "battery", "home"] as const;
export type SideName = (typeof SIDES)[number];
/** The parts of the charger, each at most one entity. */
export const CHARGER = [
  "charger_power",
  "charger_car",
  "charger_state",
  "charger_mode",
  "charger_limit",
] as const;
export type ChargerKey = (typeof CHARGER)[number];

export const MAX_DEVICES = 12;
/** One sensor, or one for each direction. */
export const MAX_SENSORS = 2;

export interface EnergyOptions {
  /** Empty: as Home Assistant says it. Two: what comes out, and what goes in. */
  readonly power: Readonly<Record<SideName, readonly string[]>>;
  /** Counts the other way round than Snugboard thinks. */
  readonly turned: { readonly grid: boolean; readonly battery: boolean };
  /** The meter of the house does not count the car. */
  readonly carApart: boolean;
  readonly level: string | null;
  readonly charger: Readonly<Record<ChargerKey, string | null>>;
  /** Null: the devices of Home Assistant. */
  readonly devices: readonly string[] | null;
}

/** `layers`: what each layer says under `modules`, the lowest first. The highest that says something decides. */
export function energyOptions(layers: readonly unknown[]): EnergyOptions {
  const last = <T>(key: string, read: (value: unknown) => T | undefined): T | undefined =>
    layers.reduce<T | undefined>(
      (below, layer) => read(own(own(layer, "energy"), key)) ?? below,
      undefined,
    );
  const ids = (key: string, most: number): readonly string[] =>
    last(key, (value) =>
      Array.isArray(value)
        ? value.filter((id): id is string => typeof id === "string").slice(0, most)
        : undefined,
    ) ?? [];
  const id = (key: string, kind = /./) =>
    last(key, (value) => (typeof value === "string" && kind.test(value) ? value : undefined)) ??
    null;
  const yes = (key: string) =>
    last(key, (value) => (typeof value === "boolean" ? value : undefined)) === true;
  const devices = ids("devices", MAX_DEVICES);
  return {
    power: {
      grid: ids("grid", MAX_SENSORS),
      solar: ids("solar", 1),
      battery: ids("battery", MAX_SENSORS),
      home: ids("home", 1),
    },
    turned: { grid: yes("grid_turned"), battery: yes("battery_turned") },
    carApart: yes("car_apart"),
    level: id("battery_level"),
    charger: {
      charger_power: id("charger_power"),
      charger_car: id("charger_car"),
      charger_state: id("charger_state"),
      charger_mode: id("charger_mode", /^(input_)?select\./),
      charger_limit: id("charger_limit", /^(input_)?number\./),
    },
    devices: devices.length === 0 ? null : devices,
  };
}
