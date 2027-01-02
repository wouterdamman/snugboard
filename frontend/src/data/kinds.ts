// What kind of thing an entity is, worked out from its domain and its device class (docs/contracts/
// 1.2-data-layer.md, section 2). One list, one function. Never a guess from a name (threat model
// T02): an unknown domain or class is "other".
import { domainOf, HARMLESS_COVER_CLASSES } from "../home/deliberate.ts";
import type { Entity } from "../home/types.ts";

export const ITEM_KINDS = [
  "light",
  "light_group",
  "switch",
  "cover",
  "garage_door",
  "gate",
  "door",
  "window",
  "motion",
  "temperature",
  "humidity",
  "climate",
  "media",
  "camera",
  "lock",
  "alarm_panel",
  "fan",
  "vacuum",
  "battery",
  "smoke",
  "co",
  "gas",
  "heat",
  "water_leak",
  "valve",
  "siren",
  // Never from `kindOf`: what somebody chose to operate (contract 3.3a), see data/model.ts.
  "control",
  "other",
] as const;

export type ItemKind = (typeof ITEM_KINDS)[number];

/**
 * Kinds that keep their place in the safety list when the entity is hidden: a hidden smoke
 * detector still raises the alarm.
 */
export const SAFETY_KINDS: readonly ItemKind[] = [
  "lock",
  "alarm_panel",
  "garage_door",
  "gate",
  "door",
  "window",
  "smoke",
  "co",
  "gas",
  "heat",
  "water_leak",
];

const TEMPERATURE_UNITS = ["\u00b0C", "\u00b0F", "K"];

/** Words that are their own kind. Written as one text: it is the first load of the page. */
const same = (words: string): [string, ItemKind][] =>
  words.split(" ").map((word) => [word, word as ItemKind]);

/** The domains that have one kind each, whatever their attributes say. */
const DOMAIN_KINDS: ReadonlyMap<string, ItemKind> = new Map([
  ...same("switch climate camera lock fan vacuum valve siren"),
  ["media_player", "media"],
  ["alarm_control_panel", "alarm_panel"],
]);

const COVER_KINDS: ReadonlyMap<string, ItemKind> = new Map([
  ...same("gate door window"),
  ["garage", "garage_door"],
]);

/**
 * Binary sensors. `lock` is a report about a lock (on means unlocked), never kind `lock`, and
 * `battery` means low when it is on. Everything not listed is "other".
 */
const BINARY_KINDS: ReadonlyMap<string, ItemKind> = new Map([
  ...same("door garage_door window motion smoke gas heat battery"),
  ["opening", "door"],
  ["occupancy", "motion"],
  ["presence", "motion"],
  ["carbon_monoxide", "co"],
  ["moisture", "water_leak"],
]);

/** Sensors. `moisture` and `carbon_monoxide` are measurements here, not alarms, so "other". */
const SENSOR_KINDS: ReadonlyMap<string, { readonly kind: ItemKind; readonly units: string[] }> =
  new Map([
    ["temperature", { kind: "temperature", units: TEMPERATURE_UNITS }],
    ["humidity", { kind: "humidity", units: ["%"] }],
    ["battery", { kind: "battery", units: ["%"] }],
  ]);

/** What can be a control when somebody chooses it (contract 3.3a). A type of its own for each. */
export const CAN_BE_CONTROL =
  /^(input_(boolean|button|number|select)|button|number|select|sc(ene|ript)|automation)$/;

function attributeText(entity: Entity, key: string): string | null {
  const value = entity.state?.attributes.get(key);
  return typeof value === "string" ? value : null;
}

/** A device class, in the form the deliberate rule compares it. */
function classOf(entity: Entity): string | null {
  const value = attributeText(entity, "device_class");
  return value === null ? null : value.trim().toLowerCase();
}

/** The domain the way the deliberate rule reads it: without capitals and spaces. */
export function domainKey(entity: Entity): string {
  return domainOf(entity.id) || entity.domain.trim().toLowerCase();
}

export function kindOf(entity: Entity): ItemKind {
  const domain = domainKey(entity);
  const fixed = DOMAIN_KINDS.get(domain);
  if (fixed !== undefined) return fixed;
  const deviceClass = classOf(entity);
  switch (domain) {
    case "light":
      return Array.isArray(entity.state?.attributes.get("entity_id")) ? "light_group" : "light";
    case "cover": {
      // The harmless classes are the ones the deliberate rule lets through, so the two agree.
      if (deviceClass === null) return "other";
      if (HARMLESS_COVER_CLASSES.includes(deviceClass)) return "cover";
      return COVER_KINDS.get(deviceClass) ?? "other";
    }
    case "binary_sensor":
      return (deviceClass === null ? undefined : BINARY_KINDS.get(deviceClass)) ?? "other";
    case "sensor": {
      const sensor = deviceClass === null ? undefined : SENSOR_KINDS.get(deviceClass);
      if (sensor === undefined) return "other";
      // A temperature needs a unit that is one: a text such as "C" or markup is not.
      const unit = attributeText(entity, "unit_of_measurement");
      return unit !== null && sensor.units.includes(unit) ? sensor.kind : "other";
    }
    default:
      return "other";
  }
}

/**
 * Domains that are not a thing of a room: they are services, places, people and the like. When they
 * have no area they are left out of the page "No room" and its count (hardening 1.10); in a room,
 * where a person put them, they stay. By domain only, never by name (threat model T02). The ones
 * not listed (light, switch, sensor, binary_sensor, lock, cover, button, input_*, number, select,
 * text, date, time, datetime, timer, counter, schedule, fan, climate, humidifier, water_heater,
 * media_player, camera, vacuum, lawn_mower, valve, siren, remote, alarm_control_panel,
 * air_quality) are things that a person operates or reads.
 */
export const NOT_A_ROOM_DOMAINS: ReadonlySet<string> = new Set([
  "sun", // the sun of the whole house
  "person", // a person is somewhere else than in a room
  "device_tracker", // where a phone is
  "zone", // a place on the map
  "geo_location", // an event somewhere outside
  "weather", // the weather of the place, not of a room
  "tts", // a voice service
  "stt", // a listening service
  "conversation", // an assistant service
  "assist_satellite", // part of the voice service
  "wake_word", // part of the voice service
  "ai_task", // a service
  "image_processing", // an analysis service
  "event", // a trigger that others listen to, not a state to read
  "scene", // acts on several rooms
  "script", // a routine, acts on the house
  "automation", // a rule, acts on the house
  "todo", // a list of the household
  "calendar", // a calendar of the household
  "update", // maintenance of a device, not of a room
  "notify", // a way to send a message
  "image", // a picture for another card, with no state to read
  "tag", // a scanned tag
]);

/**
 * Domains whose state is the moment of the last use, so `unknown` is the normal state of a thing
 * that was not used yet (hardening 1.10). By domain only; never a sensor, a lock, a detector or
 * anything that the security page watches. `unavailable` still means that it does not report.
 */
export const UNUSED_DOMAINS: ReadonlySet<string> = new Set(
  "button input_button scene event tts stt conversation notify ai_task wake_word tag image".split(
    " ",
  ),
);
