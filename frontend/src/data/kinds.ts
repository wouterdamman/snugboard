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

/**
 * The kinds whose calm state a person relies on. On old data that state is never the main word of a
 * card: a lock that was locked an hour ago is a lock we know nothing about (threat T15).
 */
export const RELIED_ON_KINDS: readonly ItemKind[] = [...SAFETY_KINDS, "motion", "battery"];

const TEMPERATURE_UNITS = ["\u00b0C", "\u00b0F", "K"];

/** The domains that have one kind each, whatever their attributes say. */
const DOMAIN_KINDS: ReadonlyMap<string, ItemKind> = new Map([
  ["switch", "switch"],
  ["climate", "climate"],
  ["media_player", "media"],
  ["camera", "camera"],
  ["lock", "lock"],
  ["alarm_control_panel", "alarm_panel"],
  ["fan", "fan"],
  ["vacuum", "vacuum"],
  ["valve", "valve"],
  ["siren", "siren"],
]);

const COVER_KINDS: ReadonlyMap<string, ItemKind> = new Map([
  ["garage", "garage_door"],
  ["gate", "gate"],
  ["door", "door"],
  ["window", "window"],
]);

/**
 * Binary sensors. `lock` is a report about a lock (on means unlocked), never kind `lock`, and
 * `battery` means low when it is on. Everything not listed is "other".
 */
const BINARY_KINDS: ReadonlyMap<string, ItemKind> = new Map([
  ["door", "door"],
  ["opening", "door"],
  ["garage_door", "garage_door"],
  ["window", "window"],
  ["motion", "motion"],
  ["occupancy", "motion"],
  ["presence", "motion"],
  ["smoke", "smoke"],
  ["carbon_monoxide", "co"],
  ["gas", "gas"],
  ["heat", "heat"],
  ["moisture", "water_leak"],
  ["battery", "battery"],
]);

/** Sensors. `moisture` and `carbon_monoxide` are measurements here, not alarms, so "other". */
const SENSOR_KINDS: ReadonlyMap<string, { readonly kind: ItemKind; readonly units: string[] }> =
  new Map([
    ["temperature", { kind: "temperature", units: TEMPERATURE_UNITS }],
    ["humidity", { kind: "humidity", units: ["%"] }],
    ["battery", { kind: "battery", units: ["%"] }],
  ]);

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
