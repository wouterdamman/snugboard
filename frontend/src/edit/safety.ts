// What the safety settings are about, as plain data (docs/contracts/2.5b-safety.md). Pure. Ids and names
// are hostile input: they are compared and given back, never turned into anything.
import { domainKey, type ItemKind } from "../data/kinds.ts";
import { securityGroupOf } from "../data/security.ts";
import type { HomeModel, Item } from "../data/types.ts";
import { requiresDeliberateAction } from "../home/deliberate.ts";
import { type Layer, put, SAFETY_LISTS } from "./layers.ts";

export type SafetyList = (typeof SAFETY_LISTS)[number];

export const HOURS_KEY = "silent_after_hours";
export const NORMAL_HOURS = 24;
/** What somebody can choose. The settings themselves take every whole number from 1 to 168. */
export const HOURS: readonly number[] = [6, 12, 24, 48, 72, 168];

/**
 * What can open something while its kind says nothing about it (threat T02), the likely ones first. Names
 * never decide.
 */
const CAN_OPEN: readonly string[] = [
  "switch",
  "button",
  "input_button",
  "input_boolean",
  "script",
  "automation",
  "scene",
  "cover",
  "light",
  "fan",
];

const DETECTORS: readonly ItemKind[] = ["smoke", "co", "gas", "heat", "water_leak"];

/** The things that a list can have, in the order of the house, and for `deliberate` first by domain. */
export function candidates(model: HomeModel, list: SafetyList): readonly Item[] {
  const lookup = (id: string) => model.snapshot.entities.get(id);
  const found = Array.from(model.items.values()).filter((item) => {
    // The ones that are gone are in the settings already.
    if (!model.snapshot.entities.has(item.id)) return false;
    switch (list) {
      case "deliberate":
        // Without the list: what asks anyway is not a choice.
        return (
          CAN_OPEN.includes(domainKey(item.entity)) &&
          !requiresDeliberateAction(item.entity, lookup)
        );
      case "inside":
        return item.kind === "door" || item.kind === "window";
      default:
        return securityGroupOf(item) !== null;
    }
  });
  if (list !== "deliberate") return found;
  const place = new Map(found.map((item, index) => [item, index]));
  const rank = (item: Item) =>
    CAN_OPEN.indexOf(domainKey(item.entity)) * found.length + (place.get(item) ?? 0);
  return found.sort((a, b) => rank(a) - rank(b));
}

export const isDetector = (item: Item): boolean => DETECTORS.includes(item.kind);

/** The ids that a layer has in a list. */
export function listed(settings: Layer, list: SafetyList): readonly string[] {
  const ids = settings[list];
  return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : [];
}

export function withListed(
  settings: Layer,
  list: SafetyList,
  ids: readonly string[],
  on: boolean,
): Layer {
  const others = listed(settings, list).filter((id) => !ids.includes(id));
  const next = on ? [...others, ...ids] : others;
  return put(settings, list, next.length === 0 ? undefined : next.sort());
}

export const withHours = (settings: Layer, hours: number): Layer =>
  put(settings, HOURS_KEY, hours === NORMAL_HOURS ? undefined : hours);

export function hoursIn(settings: Layer): number {
  const hours = settings[HOURS_KEY];
  return typeof hours === "number" ? hours : NORMAL_HOURS;
}

/** One thing that gets less safe, from the integration: "deliberate/switch.gate", or the hours. */
export function lessSafe(what: string): { readonly list: SafetyList; readonly id: string } | null {
  const slash = what.indexOf("/");
  const list = SAFETY_LISTS.find((name) => name === what.slice(0, slash));
  return list === undefined ? null : { list, id: what.slice(slash + 1) };
}
