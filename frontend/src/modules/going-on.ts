// Which states of a thing are "going on", for the list Now (docs/contracts/3.2-modules.md, section 5). Pure.
// By domain, device class and state, never by a name (threat T02). A thing is only looked at after a person
// chose it. An alarm is not in here: it has the line on top of Home, which no module can hide.
import { domainKey } from "../data/kinds.ts";
import type { Item } from "../data/types.ts";
import { parseDecimal } from "../home/text.ts";
import type { NowRow } from "./options.ts";

/** Our words for what goes on. */
export const GOING_ON = [
  "on",
  "running",
  "charging",
  "pluggedIn",
  "moving",
  "motion",
  "detected",
  "problem",
  "low",
  "light",
  "connected",
  "update",
  "open",
  "opening",
  "closing",
  "playing",
  "cleaning",
  "mowing",
  "returning",
  "error",
  "heating",
  "cooling",
  "drying",
  "rain",
  "pouring",
  "snow",
  "sleet",
  "hail",
  "thunder",
  "thunderRain",
  "severe",
] as const;
export type GoingOn = (typeof GOING_ON)[number];

type Table = ReadonlyMap<string, GoingOn>;
const table = (words: string): Table =>
  new Map(
    words.split(" ").map((pair) => {
      const [state, word] = pair.split(":") as [string, string?];
      return [state, (word ?? state) as GoingOn] as const;
    }),
  );
const ON = table("on");
const COVER = table("open opening closing");

/** The states that Home Assistant defines per domain (the sources are in data/state-words.ts). */
const BY_DOMAIN: ReadonlyMap<string, Table> = new Map([
  ["light", ON],
  ["switch", ON],
  ["fan", ON],
  ["input_boolean", ON],
  ["humidifier", ON],
  ["remote", ON],
  ["group", ON],
  ["script", table("on:running")],
  ["timer", table("active:running")],
  ["cover", COVER],
  ["valve", COVER],
  ["media_player", table("playing buffering:playing")],
  ["vacuum", table("cleaning returning error")],
  ["lawn_mower", table("mowing returning error")],
  [
    "weather",
    table(
      "rainy:rain pouring snowy:snow snowy-rainy:sleet hail lightning:thunder lightning-rainy:thunderRain exceptional:severe",
    ),
  ],
]);
/** What a thermostat says that it does (`hvac_action`). Its state is only what somebody wants. */
const ACTIONS = table("heating preheating:heating cooling drying");

/** Binary sensors by class. A class that is not here is only "On". */
const BY_CLASS = table(
  "running battery_charging:charging plug:pluggedIn moving motion occupancy:motion presence:motion " +
    "sound:detected vibration:detected cold:detected problem battery:low light connectivity:connected " +
    "update opening:open door:open window:open garage_door:open",
);
/** These watch over the house. The line on top of Home speaks for them. */
const ALARMS: ReadonlySet<string> = new Set(
  "smoke carbon_monoxide gas heat moisture safety tamper glass_break lock".split(" "),
);
/** Their state always says something, so somebody has to say when it counts. */
export const NEEDS_CONDITION: ReadonlySet<string> = new Set([
  "sensor",
  "select",
  "input_select",
  "number",
  "input_number",
  "input_text",
  "text",
]);

const attribute = (item: Item, key: string) => item.entity.state?.attributes.get(key);
const classOf = (item: Item): string => {
  const value = attribute(item, "device_class");
  return typeof value === "string" ? value.trim().toLowerCase() : "";
};

/** Whether the gear menu offers it. An alarm is not offered: it has its own line on Home. */
export function canTakePart(item: Item): boolean {
  const domain = domainKey(item.entity);
  if (domain === "binary_sensor") return !ALARMS.has(classOf(item));
  return domain === "climate" || BY_DOMAIN.has(domain) || NEEDS_CONDITION.has(domain);
}

/** Our word for what goes on with a thing by itself, or null. Only for a thing that reports. */
export function goingOn(item: Item): GoingOn | null {
  const { state } = item.entity;
  if (state === null || !canTakePart(item)) return null;
  const domain = domainKey(item.entity);
  if (domain === "binary_sensor")
    return state.value === "on" ? (BY_CLASS.get(classOf(item)) ?? "on") : null;
  if (domain === "climate") return ACTIONS.get(attribute(item, "hvac_action") as string) ?? null;
  return BY_DOMAIN.get(domain)?.get(state.value) ?? null;
}

type Condition = Pick<NowRow, "is" | "isNot" | "above" | "below">;

export const hasCondition = ({ is, isNot, above, below }: Condition): boolean =>
  is !== undefined || isNot !== undefined || above !== undefined || below !== undefined;

/**
 * Whether a row shows, for a thing that reports. Every condition that is given must hold. Null: nobody can
 * say it, because the state is empty, or no number while the row asks for one.
 */
export function meets(item: Item, when: Condition): boolean | null {
  const { is, isNot, above, below } = when;
  const value = item.entity.state?.value;
  if (value === undefined || value.trim() === "") return null;
  if (!hasCondition(when)) return goingOn(item) !== null;
  if (is !== undefined && !is.includes(value)) return false;
  if (isNot?.includes(value)) return false;
  if (above === undefined && below === undefined) return true;
  const number = parseDecimal(value);
  if (number === null) return null;
  return (above === undefined || number > above) && (below === undefined || number < below);
}
