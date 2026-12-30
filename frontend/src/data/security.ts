// What belongs on the security page and how bad each thing is (contract 1.9, section 6). Pure: no
// page, no Lit, no cards. It is in the first load, because the home shows one line about it.
// An item is judged by its domain, its kind and its device class, never by a name (threat T02).
// Every attribute is hostile input: a class can be any type, so it is compared trimmed and in lower
// case, as kinds.ts does. Hidden and diagnostic items count too (T33).
import { domainKey, SAFETY_KINDS } from "./kinds.ts";
import { meaning } from "./meaning.ts";
import type { HomeModel, Item } from "./types.ts";

export type SecurityLevel = "alarm" | "open" | "silent" | "unsure" | "calm";

/** The groups of the page, in the order the page shows them. */
export type SecurityGroup = "locks" | "entries" | "doors" | "detectors" | "valves";
export interface SecuritySummary {
  readonly state: "loading" | "none" | "alarm" | "attention" | "unsure" | "calm";
  readonly alarm: readonly Item[];
  readonly open: readonly Item[];
  readonly silent: readonly Item[];
  readonly unsure: readonly Item[];
  readonly total: number;
}

/**
 * Binary sensors without a kind of their own that watch over the house, and what "on" means (decision
 * 0023). A vibration asks for a look and is no alarm: the sensor can be on a washing machine. The
 * class `sound` is not here: Home Assistant only says that there is a sound, and has `glass_break`
 * for glass.
 */
const WATCHERS: ReadonlyMap<string, "alarm" | "open"> = new Map([
  ["lock", "open"],
  ["safety", "alarm"],
  ["tamper", "alarm"],
  ["glass_break", "alarm"],
  ["vibration", "open"],
]);

/** The device class as a comparable text, or null when it is not a text. */
function classOf(item: Item): string | null {
  const value = item.entity.state?.attributes.get("device_class");
  return typeof value === "string" ? value.trim().toLowerCase() : null;
}

/**
 * The group of an item, or null when it does not belong on the page. The rule: things that keep
 * people out, things that warn, and everything of which we cannot tell that it is neither.
 */
export function securityGroupOf(item: Item): SecurityGroup | null {
  // Whatever it is: somebody said that it has to be there, and it does not report.
  return naturalGroup(item) ?? (item.watch === "must" ? "detectors" : null);
}

function naturalGroup(item: Item): SecurityGroup | null {
  switch (item.kind) {
    case "lock":
    case "alarm_panel":
      return "locks";
    case "garage_door":
    case "gate":
      return "entries";
    case "door":
    case "window":
      return "doors";
    case "smoke":
    case "co":
    case "gas":
    case "heat":
    case "water_leak":
    case "siren":
      return "detectors";
    case "valve":
      return "valves";
    case "other":
      break;
    default:
      return null;
  }
  const domain = domainKey(item.entity);
  // A cover without a class, or with one we do not know, can be a garage door.
  if (domain === "cover") return "entries";
  if (domain !== "binary_sensor") return null;
  const deviceClass = classOf(item);
  if (deviceClass === "lock") return "locks";
  if (deviceClass !== null && WATCHERS.has(deviceClass)) return "detectors";
  // No class, and unavailable or without any state: it could be the smoke detector (1.2, section 5).
  // `unknown` and a live state without a class are different: Home Assistant has no class for those.
  if (deviceClass === null || deviceClass === "") {
    const state = item.entity.state;
    if (state === null || state.availability === "unavailable") return "detectors";
  }
  return null;
}

/**
 * Whether what it says counts. An administrator can say that a door is inside, or take a thing off the
 * Security page (contract 2.5b). Then the page, its line on the home and the tile of the room say
 * nothing about it, except an alarm: smoke, water or a siren always counts (threat T33).
 */
export const counts = (item: Item): boolean =>
  item.watch !== "less" || securityLevel(item, true) === "alarm";

/**
 * Whether something watches over the house: everything the security page is about, also when somebody
 * took it off. The room tile
 * and the cards ask this function and `securityLevel`; none of them has a list of its own.
 */
export function isWatched(item: Item): boolean {
  return SAFETY_KINDS.includes(item.kind) || securityGroupOf(item) !== null;
}

/**
 * Whether the tile of its room speaks about a watched item: when it counts. The one exception to the shared rule
 * (decision 0028): a hidden binary sensor without a class that is unavailable. Somebody put it away,
 * and nothing says that it watches, so "Check sensor" would stay on the tile for good. The Security
 * page still counts it. An item with a class always speaks. So does one without any state: its class
 * is part of the state, so it can be a smoke detector.
 */
export function speaksOnTile(item: Item): boolean {
  const { hidden, state } = item.entity;
  return (
    counts(item) &&
    !(
      hidden &&
      state?.availability === "unavailable" &&
      domainKey(item.entity) === "binary_sensor" &&
      !classOf(item)
    )
  );
}

/** Calm only when Home Assistant says so; any word we did not expect needs a look. */
function baseLevel(item: Item, word: ReturnType<typeof meaning>): "alarm" | "open" | "calm" {
  switch (item.kind) {
    case "smoke":
    case "co":
    case "gas":
    case "heat":
    case "water_leak":
      return word === "detected" ? "alarm" : word === "clear" ? "calm" : "open";
    case "lock":
      return word === "jammed" ? "alarm" : word === "locked" ? "calm" : "open";
    case "alarm_panel":
      if (word === "triggered") return "alarm";
      return word === "disarmed" || word.startsWith("armed_") ? "calm" : "open";
    case "door":
    case "window":
    case "garage_door":
    case "gate":
      return word === "closed" ? "calm" : "open";
    case "valve":
      // Open is not a warning: a valve is shown because it can shut off water or gas.
      return "calm";
    case "siren":
      return word === "on" ? "alarm" : word === "off" ? "calm" : "open";
    default:
      break;
  }
  const domain = domainKey(item.entity);
  if (domain === "cover") return word === "closed" ? "calm" : "open";
  // The silent classless binary sensor never gets here with a word.
  if (word === "off") return "calm";
  return (word === "on" ? WATCHERS.get(classOf(item) ?? "") : undefined) ?? "open";
}

/**
 * How bad one item is. `live` is whether the data of the house is current. A warning stays a
 * warning on old data; a calm state on old data is not known now (`unsure`). An item that says
 * nothing we know is `silent`, never calm.
 */
export function securityLevel(item: Item, live: boolean): SecurityLevel {
  const word = meaning(item);
  if (word === "unreported") return "silent";
  const level = baseLevel(item, word);
  return level === "calm" && !live ? "unsure" : level;
}

interface Analysis {
  readonly items: readonly Item[];
  readonly summary: SecuritySummary;
}

const analyses = new WeakMap<HomeModel, Analysis>();

/** Whether the data of the model is current: connected and complete. */
export function isLive(model: HomeModel): boolean {
  return model.snapshot.freshness === "live" && model.snapshot.connection === "connected";
}

function analyse(model: HomeModel): Analysis {
  let analysis = analyses.get(model);
  if (analysis !== undefined) return analysis;
  const items: Item[] = [];
  model.items.forEach((item) => {
    if (securityGroupOf(item) !== null && counts(item)) items.push(item);
  });
  const live = isLive(model);
  const alarm: Item[] = [];
  const open: Item[] = [];
  const silent: Item[] = [];
  const unsure: Item[] = [];
  for (const item of items) {
    const level = securityLevel(item, live);
    if (level === "alarm") alarm.push(item);
    else if (level === "open") open.push(item);
    else if (level === "silent") silent.push(item);
    else if (level === "unsure") unsure.push(item);
  }
  let state: SecuritySummary["state"];
  if (model.snapshot.freshness === "loading") state = "loading";
  else if (items.length === 0) state = "none";
  else if (alarm.length > 0) state = "alarm";
  else if (open.length > 0 || silent.length > 0) state = "attention";
  else if (unsure.length > 0) state = "unsure";
  else state = "calm";
  analysis = { items, summary: { state, alarm, open, silent, unsure, total: items.length } };
  analyses.set(model, analysis);
  return analysis;
}

/** Every item of the page, hidden and diagnostic ones too, in the order of the model. */
export function securityItems(model: HomeModel): readonly Item[] {
  return analyse(model).items;
}

/** Cached per model. */
export function securitySummary(model: HomeModel): SecuritySummary {
  return analyse(model).summary;
}
