// One word for what the state of an item means, from a fixed list (threat model T15). Only a state
// that Home Assistant defines for that kind has a word. A silent or missing item, and any other
// text, is "unreported": never clear, closed, locked, ok or off.
import { parseDecimal } from "../home/text.ts";
import { domainKey } from "./kinds.ts";
import type { Item } from "./types.ts";

export type Meaning =
  | "on"
  | "off"
  | "open"
  | "closed"
  | "opening"
  | "closing"
  | "locked"
  | "unlocked"
  | "locking"
  | "unlocking"
  | "jammed"
  | "detected"
  | "clear"
  | "low"
  | "ok"
  | "value"
  | "disarmed"
  | "armed_home"
  | "armed_away"
  | "armed_night"
  | "armed_vacation"
  | "armed_custom_bypass"
  | "pending"
  | "arming"
  | "disarming"
  | "triggered"
  | "heat"
  | "cool"
  | "heat_cool"
  | "auto"
  | "dry"
  | "fan_only"
  | "idle"
  | "playing"
  | "paused"
  | "buffering"
  | "recording"
  | "streaming"
  | "cleaning"
  | "docked"
  | "returning"
  | "error"
  | "unreported";

/** Maps, never plain objects: a state such as `__proto__` must not find anything. */
type Words = ReadonlyMap<string, Meaning>;

/** The states are the words themselves. */
function same(...states: Meaning[]): Words {
  return new Map(states.map((state) => [state, state]));
}

const ON_OFF = same("on", "off");
const COVER = same("open", "closed", "opening", "closing");
const OPEN_CLOSED: Words = new Map([
  ["on", "open"],
  ["off", "closed"],
]);
const DETECTED_CLEAR: Words = new Map([
  ["on", "detected"],
  ["off", "clear"],
]);
/** A binary battery sensor is on when the battery is low. */
const LOW_OK: Words = new Map([
  ["on", "low"],
  ["off", "ok"],
]);

const LOCK = same("locked", "unlocked", "locking", "unlocking", "jammed", "open", "opening");
const ALARM = same(
  "disarmed",
  "armed_home",
  "armed_away",
  "armed_night",
  "armed_vacation",
  "armed_custom_bypass",
  "pending",
  "arming",
  "disarming",
  "triggered",
);
const CLIMATE = same("off", "heat", "cool", "heat_cool", "auto", "dry", "fan_only");
const MEDIA = same("off", "on", "idle", "playing", "paused", "buffering");
const CAMERA = same("idle", "recording", "streaming");
const VACUUM = same("cleaning", "docked", "idle", "paused", "returning", "error");

const BY_DOMAIN: ReadonlyMap<string, Words> = new Map([
  ["light", ON_OFF],
  ["switch", ON_OFF],
  ["fan", ON_OFF],
  ["siren", ON_OFF],
  ["input_boolean", ON_OFF],
  ["script", ON_OFF],
  ["cover", COVER],
  ["valve", COVER],
  ["lock", LOCK],
  ["alarm_control_panel", ALARM],
  ["climate", CLIMATE],
  ["media_player", MEDIA],
  ["camera", CAMERA],
  ["vacuum", VACUUM],
]);

/** Binary sensors: what on means depends on the class, which is the kind. */
function binaryWords(item: Item): Words {
  switch (item.kind) {
    case "door":
    case "window":
    case "garage_door":
      return OPEN_CLOSED;
    case "motion":
    case "smoke":
    case "co":
    case "gas":
    case "heat":
    case "water_leak":
      return DETECTED_CLEAR;
    case "battery":
      return LOW_OK;
    default:
      // A class we do not know: on and off, and no claim about what they mean.
      return ON_OFF;
  }
}

export function meaning(item: Item): Meaning {
  if (item.report !== "live" || item.entity.state === null) return "unreported";
  const value = item.entity.state.value;
  const domain = domainKey(item.entity);
  if (domain === "sensor") {
    // A measurement has no word of its own, and a number that is not one has none at all.
    const measures =
      item.kind === "temperature" || item.kind === "humidity" || item.kind === "battery";
    return measures && parseDecimal(value) !== null ? "value" : "unreported";
  }
  const words = domain === "binary_sensor" ? binaryWords(item) : BY_DOMAIN.get(domain);
  return words?.get(value) ?? "unreported";
}
