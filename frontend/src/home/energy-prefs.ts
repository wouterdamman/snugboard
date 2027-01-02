// What the energy settings of Home Assistant say about the meters (docs/contracts/3.3d-energy.md, section 1). Pure.
// The answer is hostile: what has the wrong type is as if it was not there, and an id is only kept in the form of one.
import { cleanName } from "./text.ts";

/** One meter, or the meters of one thing. Energy counts up, power has the sign of the contract. */
export interface EnergyMeter {
  readonly name: string | null;
  /** Power: positive is from the grid, from the sun, out of the battery, or used. */
  readonly rate: string | null;
  /** Energy from the grid, from the sun, out of the battery, or used. */
  readonly from: readonly string[];
  /** Energy to the grid or into the battery. */
  readonly to: readonly string[];
  readonly level: string | null;
  /** In kWh, or the sensor that says it. */
  readonly capacity: number | string | null;
}

export interface EnergyDevice {
  readonly id: string;
  readonly name: string | null;
  readonly rate: string | null;
  /** Home Assistant counts it within this one. */
  readonly within: string | null;
}

export interface EnergyPrefs {
  readonly grid: readonly EnergyMeter[];
  readonly solar: readonly EnergyMeter[];
  readonly battery: readonly EnergyMeter[];
  readonly home: readonly EnergyMeter[];
  readonly devices: readonly EnergyDevice[];
}

export const NO_PREFS: EnergyPrefs = { grid: [], solar: [], battery: [], home: [], devices: [] };

/** No home that we know has more, and an answer can have thousands. */
const MAX_METERS = 50;
/** An entity, or a statistic that is no entity: then there is a colon in place of the dot. */
const STATISTIC = /^[a-z0-9_]+[.:][a-z0-9_]+$/;
const MAX_ID = 255;

export const isStatistic = (id: unknown): id is string =>
  typeof id === "string" && id.length <= MAX_ID && STATISTIC.test(id);

type Raw = Readonly<Record<string, unknown>>;
const fieldOf = (from: unknown, key: string): unknown =>
  typeof from === "object" && from !== null && Object.prototype.hasOwnProperty.call(from, key)
    ? (from as Raw)[key]
    : undefined;
const listOf = (from: unknown, key: string): readonly unknown[] => {
  const list = fieldOf(from, key);
  return Array.isArray(list) ? list.slice(0, MAX_METERS) : [];
};
const idIn = (from: unknown, key: string): string | null => {
  const id = fieldOf(from, key);
  return isStatistic(id) ? id : null;
};
const idsIn = (from: unknown, ...keys: readonly string[]) =>
  keys.map((key) => idIn(from, key)).filter((id): id is string => id !== null);

function meterOf(kind: string, raw: unknown): EnergyMeter {
  const total = (whole: string, ...parts: readonly string[]) => {
    const one = idsIn(raw, whole);
    // New in 2026.12: a battery can have its energy per direction in place of a total.
    return one.length > 0 ? one : idsIn(raw, ...parts);
  };
  const capacity = fieldOf(raw, "capacity");
  const battery = kind === "battery";
  return {
    name: cleanName(fieldOf(raw, "name")),
    rate: idIn(raw, "stat_rate"),
    from:
      kind === "home"
        ? idsIn(raw, "stat_energy_to")
        : total(
            "stat_energy_from",
            ...(battery ? ["stat_energy_to_home", "stat_energy_to_grid"] : []),
          ),
    to:
      kind === "grid" || battery
        ? total(
            "stat_energy_to",
            ...(battery ? ["stat_energy_from_grid", "stat_energy_from_solar"] : []),
          )
        : [],
    level: battery ? idIn(raw, "stat_soc") : null,
    capacity: !battery
      ? null
      : typeof capacity === "number" && capacity > 0 && Number.isFinite(capacity)
        ? capacity
        : idIn(raw, "entity_capacity"),
  };
}

/** The answer of `energy/get_prefs`. Anything else gives no meters. */
export function readPrefs(answer: unknown): EnergyPrefs {
  const sources = listOf(answer, "energy_sources");
  const of = (kind: string) =>
    sources
      .filter((raw) => fieldOf(raw, "type") === kind)
      .map((raw) => meterOf(kind, raw))
      .filter(
        ({ rate, from, to, level }) =>
          rate !== null || level !== null || from.length + to.length > 0,
      );
  return {
    grid: of("grid"),
    solar: of("solar"),
    battery: of("battery"),
    home: of("home"),
    devices: listOf(answer, "device_consumption").reduce<EnergyDevice[]>((all, raw) => {
      const id = idIn(raw, "stat_consumption");
      return id === null
        ? all
        : [
            ...all,
            {
              id,
              name: cleanName(fieldOf(raw, "name")),
              rate: idIn(raw, "stat_rate"),
              within: idIn(raw, "included_in_stat"),
            },
          ];
    }, []),
  };
}

/** Every id in the settings: only of these, and of entities that we know, the history may be asked. */
export const idsOf = (prefs: EnergyPrefs): readonly string[] => [
  ...[...prefs.grid, ...prefs.solar, ...prefs.battery, ...prefs.home].reduce<string[]>(
    (all, { rate, from, to }) => [...all, ...(rate === null ? [] : [rate]), ...from, ...to],
    [],
  ),
  ...prefs.devices.map(({ id }) => id),
];
