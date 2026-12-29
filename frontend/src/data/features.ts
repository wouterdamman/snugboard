// What a device can do, read from `supported_features` and the attributes of its state. Every
// value comes from the house and is hostile input: a value of the wrong type, or outside its
// limits, means "absent". A card offers a control only when this file says the device has it.
//
// The flags are the same in Home Assistant 2026.11.0 and 2026.12.3 (`const.py` of each component,
// checked by the product owner, 2026-12-29).
import { cleanName } from "../home/text.ts";
import type { Item } from "./types.ts";

export const COVER_FEATURES = {
  open: 1,
  close: 2,
  setPosition: 4,
  stop: 8,
  openTilt: 16,
  closeTilt: 32,
  stopTilt: 64,
  setTiltPosition: 128,
} as const;

export const CLIMATE_FEATURES = {
  targetTemperature: 1,
  targetTemperatureRange: 2,
  presetMode: 16,
  turnOff: 128,
  turnOn: 256,
} as const;

export const MEDIA_FEATURES = {
  pause: 1,
  volumeSet: 4,
  volumeMute: 8,
  previousTrack: 16,
  nextTrack: 32,
  turnOn: 128,
  turnOff: 256,
  volumeStep: 1024,
  stop: 4096,
  play: 16384,
} as const;

export const FAN_FEATURES = {
  setSpeed: 1,
  oscillate: 2,
  turnOff: 16,
  turnOn: 32,
} as const;

export const VACUUM_FEATURES = {
  pause: 4,
  stop: 8,
  returnHome: 16,
  locate: 512,
  start: 8192,
} as const;

export const ALARM_FEATURES = {
  armHome: 1,
  armAway: 2,
  armNight: 4,
  armCustomBypass: 16,
  armVacation: 32,
} as const;

export const LOCK_FEATURES = {
  open: 1,
} as const;

/** The largest value that is looked at: Home Assistant's flags fit in 31 bits. */
const MAX_FEATURES = 0x7fffffff;
/** The longest list that is read, and the longest text in it. */
export const MAX_LIST_ITEMS = 50;

function attributeOf(item: Item, key: string): unknown {
  return item.entity.state?.attributes.get(key);
}

export interface NumberLimits {
  readonly min: number;
  readonly max: number;
  /** Only whole numbers pass. */
  readonly whole?: boolean;
}

/** The number of an attribute, or null: not a number, not finite, outside the limits. */
export function numberAttr(item: Item, key: string, limits: NumberLimits): number | null {
  const value = attributeOf(item, key);
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  if (value < limits.min || value > limits.max) return null;
  if (limits.whole === true && !Number.isInteger(value)) return null;
  return value;
}

/** The text of an attribute, cleaned like a name, or null when it is not text or empty. */
export function textAttr(item: Item, key: string): string | null {
  return cleanName(attributeOf(item, key));
}

/** `true` or `false` only. Anything else (a text "true", 1, null) is null: not reported. */
export function flagAttr(item: Item, key: string): boolean | null {
  const value = attributeOf(item, key);
  return typeof value === "boolean" ? value : null;
}

/** A list of cleaned texts, at most MAX_LIST_ITEMS, without the ones that are not text. */
export function listAttr(item: Item, key: string, max: number = MAX_LIST_ITEMS): readonly string[] {
  const value = attributeOf(item, key);
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const entry of value.slice(0, Math.max(0, Math.min(max, MAX_LIST_ITEMS)))) {
    const text = cleanName(entry);
    if (text !== null) out.push(text);
  }
  return out;
}

/** The flags of `supported_features`, or 0 when the attribute is missing or strange. */
export function supportedFeatures(item: Item): number {
  return numberAttr(item, "supported_features", { min: 0, max: MAX_FEATURES, whole: true }) ?? 0;
}

/** True when every bit of `flag` is set. A missing or strange attribute means: not supported. */
export function hasFeature(item: Item, flag: number): boolean {
  return flag > 0 && (supportedFeatures(item) & flag) === flag;
}

/** The colour modes of a light that are not on and off only. */
const PLAIN_MODES: readonly string[] = ["onoff", "unknown"];

export function colorModes(item: Item): readonly string[] {
  return listAttr(item, "supported_color_modes");
}

/** A light that can be dimmed: it has a colour mode other than `onoff` and `unknown`. */
export function canDim(item: Item): boolean {
  return colorModes(item).some((mode) => !PLAIN_MODES.includes(mode));
}

/** A light that has a colour temperature (the mode `color_temp`). */
export function canTuneWhite(item: Item): boolean {
  return colorModes(item).includes("color_temp");
}

/** Whole numbers from 1000 to 20000 kelvin, as the rule for `color_temp_kelvin` has it. */
export const KELVIN_LIMITS: NumberLimits = { min: 1000, max: 20000 };
export const BRIGHTNESS_LIMITS: NumberLimits = { min: 0, max: 255 };
