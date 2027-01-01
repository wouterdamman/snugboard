// The sign of a row of Now (contract 3.2, section 5): what somebody chose, else its own icon in Home
// Assistant when we have the same one, else the kind of thing. Never from a name. Pure, but for the drawing.
import type { SVGTemplateResult } from "lit";
import type { Item } from "../data/types.ts";
import { firstIcon } from "../icons/first.ts";
import { homeIcon } from "../icons/home-paths.ts";
import { icon } from "../icons/icons.ts";
import type { Sign } from "./options.ts";

const DRAWN: Readonly<Record<Sign, () => SVGTemplateResult>> = {
  washer: () => homeIcon("washer"),
  dishwasher: () => homeIcon("dishwasher"),
  car: () => homeIcon("car"),
  bin: () => homeIcon("bin"),
  tv: () => homeIcon("tv"),
  music: () => icon("music"),
  light: () => firstIcon("light-on"),
  power: () => icon("bolt"),
  heat: () => firstIcon("temperature"),
  water: () => firstIcon("humidity"),
  vacuum: () => icon("vacuum"),
  door: () => icon("door-open"),
  motion: () => icon("motion"),
  print: () => homeIcon("print"),
  clock: () => homeIcon("clock"),
  other: () => icon("other"),
};
export const drawSign = (sign: Sign): SVGTemplateResult => DRAWN[sign]();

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
