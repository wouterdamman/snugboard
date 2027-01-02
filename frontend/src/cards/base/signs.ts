// The sign of a thing in a row (contract 3.2, section 5, and 3.3a): what its icon in Home Assistant is when we have
// the same one, else the kind of thing. Never from a name. Pure, but for the drawing. Now uses it, and so does
// every row that operates something (item-card.ts).
import type { SVGTemplateResult } from "lit";
import type { Item } from "../../data/types.ts";
import { type IconName, icon } from "../../icons/icons.ts";
import type { Sign } from "../../modules/options.ts";

/** The signs that every page has. The others come with the modules on Home (modules/signs.ts). */
const HERE: Readonly<Partial<Record<Sign, IconName>>> = {
  music: "music",
  light: "light-on",
  power: "bolt",
  heat: "temperature",
  water: "humidity",
  vacuum: "vacuum",
  door: "door-open",
  motion: "motion",
};
/** Null: its picture is not here, so the caller draws the kind of thing. */
export function signHere(sign: Sign): SVGTemplateResult | null {
  const name = HERE[sign];
  return name === undefined ? null : icon(name);
}

/** The names of icons in Home Assistant that are one of ours. The icon is hostile: it is only compared. */
const ICONS: readonly (readonly [RegExp, Sign])[] = [
  [/^mdi:(washing-machine|tumble-dryer)/, "washer"],
  [/^mdi:dishwasher/, "dishwasher"],
  [/^mdi:(car|ev-)/, "car"],
  [/^mdi:(trash-can|delete|recycle)/, "bin"],
  [/^mdi:television/, "tv"],
  [/^mdi:(music|speaker|cast)/, "music"],
  [/^mdi:(lightbulb|lamp|ceiling-light)/, "light"],
  [/^mdi:(flash|lightning-bolt|power|solar)/, "power"],
  [/^mdi:(thermometer|radiator|fire)/, "heat"],
  [/^mdi:(water|shower)/, "water"],
  [/^mdi:robot-vacuum/, "vacuum"],
  [/^mdi:(door|gate|garage|window)/, "door"],
  [/^mdi:(motion-sensor|run|walk)/, "motion"],
  [/^mdi:printer/, "print"],
  [/^mdi:(clock|timer|calendar)/, "clock"],
];

const KINDS: Readonly<Partial<Record<Item["kind"], Sign>>> = {
  light: "light",
  light_group: "light",
  switch: "power",
  garage_door: "door",
  gate: "door",
  door: "door",
  window: "door",
  motion: "motion",
  temperature: "heat",
  climate: "heat",
  humidity: "water",
  valve: "water",
  media: "music",
  vacuum: "vacuum",
  battery: "power",
};
/** By the class of a sensor, where its kind says too little. */
const CLASSES: ReadonlyMap<unknown, Sign> = new Map([
  ["power", "power"],
  ["energy", "power"],
  ["current", "power"],
  ["plug", "power"],
  ["battery_charging", "power"],
  ["duration", "clock"],
  ["timestamp", "clock"],
] as const);

export function signOf(item: Item): Sign {
  const { iconName, domain, state } = item.entity;
  return (
    (iconName === null ? undefined : ICONS.find(([name]) => name.test(iconName))?.[1]) ??
    CLASSES.get(state?.attributes.get("device_class")) ??
    KINDS[item.kind] ??
    (domain === "timer" ? "clock" : "other")
  );
}
