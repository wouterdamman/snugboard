// The rules for the data of a call (threat T03b): which keys a service may have, and which values. Apart from
// deliberate.ts, because no page needs it to draw: this file comes with the dialog, after the page, or with the
// first action that has data (cards/base/start-action.ts), and gives its rules to the sources when it arrives. Until then a source refuses every call with data.
import { domainOf, hasFit, setDataRules } from "./deliberate.ts";

/**
 * The only keys that service data may have, per domain and service (threat T03b). Everything
 * else is refused, because Home Assistant adds the target of a call to the service data
 * (`service_data.update(target)`, core.py in 2026.12.3): `area_id`, `device_id`, `floor_id` and
 * `label_id` would add more targets, and a blind with `area_id` in its data could open a garage
 * door in that area without the deliberate step.
 *
 * Only our own cards build service data. A card that needs another pair adds it here, with a
 * test and a look at what Home Assistant does with it. Never add a key that names a target.
 * The field names and ranges are those of Home Assistant's own `services.yaml` (core 2026.12).
 */
export type DataRule = (value: unknown) => boolean;

function between(min: number, max: number): DataRule {
  // NaN fails both comparisons, and the limits keep Infinity out.
  return (value) => typeof value === "number" && value >= min && value <= max;
}

/** The longest code of a lock or an alarm panel, and the longest preset name, that is sent. */
const MAX_TEXT_LENGTH = 64;
/** The modes of a thermostat, as Home Assistant names them (`HVACMode`). */
const HVAC_MODES: readonly string[] = [
  "off",
  "heat",
  "cool",
  "heat_cool",
  "auto",
  "dry",
  "fan_only",
];
/** Control and format characters (Unicode Cc and Cf), as `cleanName` removes them. */
const INVISIBLE = /[\p{Cc}\p{Cf}]/u;

// Constants and not one object: the build gives them short names.
const percent = between(0, 100);
const wholePercent: DataRule = (value) => Number.isInteger(value) && percent(value);
const kelvin = between(1000, 20_000);
const seconds = between(0, 300);
const degrees = between(-100, 400);
const flag: DataRule = (value) => typeof value === "boolean";
const code: DataRule = (value) =>
  typeof value === "string" && value !== "" && value.length <= MAX_TEXT_LENGTH;
const label: DataRule = (value) => code(value) && !INVISIBLE.test(value as string);
const hvacMode: DataRule = (value) => HVAC_MODES.includes(value as string);

/** Home Assistant has no longer state than this, so a longer option can never be the state. */
export const MAX_OPTION_LENGTH = 255;
// Only with the check against the entity itself, which comes with the card of a control (home/control-data.ts).
const SET_VALUE = { value: (value: unknown) => hasFit() && Number.isFinite(value) };
const SELECT_OPTION = {
  option: (value: unknown) =>
    hasFit() && typeof value === "string" && value.length <= MAX_OPTION_LENGTH,
};

/** A key, a source or an app of a TV: also only with that check (home/remote-check.ts). */
const listed = SELECT_OPTION.option;

const CODE = { code };

/** `domain`, then `service`, then the keys of that pair with their value rule. */
const SERVICE_DATA_SOURCE: Readonly<
  Record<string, Readonly<Record<string, Readonly<Record<string, DataRule>>>>>
> = {
  light: {
    turn_on: {
      brightness: between(0, 255),
      brightness_pct: percent,
      color_temp_kelvin: kelvin,
      transition: seconds,
    },
    turn_off: { transition: seconds },
  },
  cover: {
    set_cover_position: { position: percent },
    set_cover_tilt_position: { tilt_position: percent },
  },
  lock: { lock: CODE, unlock: CODE, open: CODE },
  alarm_control_panel: {
    alarm_arm_home: CODE,
    alarm_arm_away: CODE,
    alarm_arm_night: CODE,
    alarm_arm_vacation: CODE,
    alarm_arm_custom_bypass: CODE,
    alarm_disarm: CODE,
  },
  climate: {
    set_temperature: {
      temperature: degrees,
      target_temp_low: degrees,
      target_temp_high: degrees,
      hvac_mode: hvacMode,
    },
    set_hvac_mode: { hvac_mode: hvacMode },
    set_preset_mode: { preset_mode: label },
  },
  fan: { set_percentage: { percentage: wholePercent }, oscillate: { oscillating: flag } },
  media_player: {
    volume_set: { volume_level: between(0, 1) },
    volume_mute: { is_volume_muted: flag },
    select_source: { source: listed },
    // Goes to the domain of its integration: `webostv.button` (contract 3.3b).
    button: { button: listed },
    // One speaker at a time, and only with the check of home/speaker-check.ts.
    join: {
      group_members: (value: unknown) =>
        hasFit() && Array.isArray(value) && value.length === 1 && typeof value[0] === "string",
    },
  },
  remote: { send_command: { command: listed }, turn_on: { activity: listed } },
  number: { set_value: SET_VALUE },
  input_number: { set_value: SET_VALUE },
  select: { select_option: SELECT_OPTION },
  input_select: { select_option: SELECT_OPTION },
};

/**
 * domain -> service -> key -> value rule. Maps, so that a service called `constructor` or a key
 * called `__proto__` is just a name that is not there.
 */
export const ALLOWED_SERVICE_DATA: ReadonlyMap<
  string,
  ReadonlyMap<string, ReadonlyMap<string, DataRule>>
> = new Map(
  Object.entries(SERVICE_DATA_SOURCE).map(([domain, services]) => [
    domain,
    new Map(
      Object.entries(services).map(([service, keys]) => [service, new Map(Object.entries(keys))]),
    ),
  ]),
);

/**
 * What is wrong with service data for one entity and service, or null. It must be a plain object:
 * a list, a Map or an object with a prototype of its own can carry a target that `Object.keys`
 * does not show. A key must be on the list of this domain and this service, and its value must
 * pass the rule of the key. The service is read exactly as it is sent: a service with other
 * capitals or spaces has no keys. It never repeats a value, because a value can be the code of a
 * lock. No data, or an empty object, is always fine: the service itself is judged elsewhere.
 */
export function dataProblem(data: unknown, entityId: string, service: string): string | null {
  if (data === undefined) return null;
  if (typeof data !== "object" || data === null || Array.isArray(data)) return "is not an object";
  const prototype: unknown = Object.getPrototypeOf(data);
  if (prototype !== Object.prototype && prototype !== null) return "is not a plain object";
  const keys = ALLOWED_SERVICE_DATA.get(domainOf(entityId))?.get(service);
  for (const key of Reflect.ownKeys(data)) {
    if (typeof key !== "string") return "has a key that is not a text";
    const rule = keys?.get(key);
    if (rule === undefined) {
      return `has a key that is not allowed for this service: ${key.slice(0, 64)}`;
    }
    const property = Object.getOwnPropertyDescriptor(data, key);
    // A getter could give another value when the call is sent.
    if (property === undefined || !("value" in property) || !property.enumerable) {
      return `has a value that is not plain: ${key}`;
    }
    if (!rule(property.value)) return `has a value that is not valid: ${key}`;
  }
  if (domainOf(entityId) === "climate" && service === "set_temperature") {
    return temperatureProblem(data as Readonly<Record<string, unknown>>);
  }
  return null;
}

/**
 * `climate.set_temperature` takes one target (`temperature`) or a range (`target_temp_low` and
 * `target_temp_high` together, low not above high), never both, never neither. Home Assistant's
 * own schema for this was not read from the pinned source, so this is the stricter rule.
 */
function temperatureProblem(data: Readonly<Record<string, unknown>>): string | null {
  const single = "temperature" in data;
  const low = "target_temp_low" in data;
  const high = "target_temp_high" in data;
  if (
    low !== high ||
    single === low ||
    (low && (data.target_temp_low as number) > (data.target_temp_high as number))
  )
    return "needs one temperature, or a range from low to high";
  return null;
}

setDataRules(dataProblem);
