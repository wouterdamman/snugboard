// Days of the history pop-up in a time zone (contract 1.4 to 1.7, section 6). A day starts at
// midnight in the time zone of Home Assistant, and has 23 or 25 hours where the clock changes. The
// zone is a name from Home Assistant (`hass.config.time_zone`), so it is hostile input: only a name
// that `Intl` accepts is used, and without one the zone of the tablet is. Pure: no DOM.
import { cleanName } from "../../home/text.ts";

/** The longest zone name that is looked at. Real ones are under 40 characters. */
const ZONE_LIMIT = 64;
const MINUTE_MS = 60_000;
/** A day is 22 to 26 hours long somewhere in the world. Start of a day plus this lands in the next one. */
const NEXT_DAY_PROBE_MS = 27 * 3_600_000;
const DAY_BEFORE_MS = 26 * 3_600_000;

const formats = new Map<string, Intl.DateTimeFormat>();

function formatOf(zone: string | undefined): Intl.DateTimeFormat {
  const key = zone ?? "";
  let format = formats.get(key);
  if (format === undefined) {
    const fields: Intl.DateTimeFormatOptions = {
      year: "numeric",
      month: "numeric",
      day: "numeric",
    };
    format = new Intl.DateTimeFormat(
      "en-US",
      zone === undefined ? fields : { ...fields, timeZone: zone },
    );
    formats.set(key, format);
  }
  return format;
}

/**
 * The zone name to use, or undefined for the zone of the tablet: a text that `Intl` accepts as a
 * time zone. Anything else (missing, not a text, too long, unknown) is not used.
 */
export function zoneName(zone: unknown): string | undefined {
  if (typeof zone !== "string" || zone.length === 0 || zone.length > ZONE_LIMIT) return undefined;
  if (cleanName(zone) !== zone) return undefined;
  try {
    formatOf(zone);
    return zone;
  } catch {
    return undefined;
  }
}

/** The zone of the tablet, or undefined when the browser does not say. */
export function tabletZone(): string | undefined {
  try {
    return new Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}

/** The calendar day of a moment in a zone as one number: 20261229. */
function dayKey(ms: number, zone: string | undefined): number {
  let year = 0;
  let month = 0;
  let day = 0;
  for (const part of formatOf(zone).formatToParts(new Date(ms))) {
    if (part.type === "year") year = Number(part.value);
    else if (part.type === "month") month = Number(part.value);
    else if (part.type === "day") day = Number(part.value);
  }
  return year * 10_000 + month * 100 + day;
}

/**
 * Midnight of the day of `ms` in `zone` (the zone of the tablet when there is none), found by
 * halving the minutes of the day before: the first minute whose calendar day is this day.
 */
export function startOfDay(ms: number, zone?: string): number {
  if (!Number.isFinite(ms)) return Number.NaN;
  const key = dayKey(ms, zone);
  let low = Math.floor((ms - DAY_BEFORE_MS) / MINUTE_MS);
  let high = Math.floor(ms / MINUTE_MS);
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (dayKey(middle * MINUTE_MS, zone) >= key) high = middle;
    else low = middle + 1;
  }
  return high * MINUTE_MS;
}

/** Midnight that follows the day of `ms`. A day has 23 or 25 hours where the clock changes. */
export function nextDay(ms: number, zone?: string): number {
  return startOfDay(startOfDay(ms, zone) + NEXT_DAY_PROBE_MS, zone);
}

/** True when two moments are on the same calendar day in the zone. */
export function sameDay(a: number, b: number, zone?: string): boolean {
  return dayKey(a, zone) === dayKey(b, zone);
}
