// Text for numbers, days and durations in the history pop-up. Everything goes through `Intl` of the
// language of the page (`languageOf`) or through our own words; a value that is not a finite number
// gives an en dash. Pure: no DOM.
import { cleanName } from "../../home/text.ts";
import { formatNumber } from "../../i18n/format.ts";
import { languageOf, messagesFor } from "../../i18n/index.ts";

const DASH = "\u2013";
const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

/** At most this many characters of a unit are shown. */
export const UNIT_LIMIT = 12;

/** A unit from the house, as text: cleaned, short, or empty. Never part of anything but a text. */
export function unitText(unit: unknown): string {
  const text = cleanName(unit);
  if (text === null) return "";
  const characters = Array.from(text);
  return characters.length <= UNIT_LIMIT
    ? text
    : `${characters.slice(0, UNIT_LIMIT).join("")}\u2026`;
}

/**
 * A measured value in the language of the page: one digit after the point when it needs one, none
 * when it does not, and a short exponent form for a number too large to read as digits.
 */
export function formatValue(language: string, value: number): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return DASH;
  if (Math.abs(value) >= 1e9) {
    const [mantissa = "0", exponent = "0"] = value.toExponential(2).split("e");
    return `${formatNumber(language, Number(mantissa), 2)}e${exponent.replace("+", "")}`;
  }
  const rounded = Math.round(value * 10) / 10;
  return formatNumber(
    language,
    Object.is(rounded, -0) ? 0 : rounded,
    Number.isInteger(rounded) ? 0 : 1,
  );
}

/** The value, a space, and the unit (when there is one). */
export function formatWithUnit(language: string, value: number, unit: string): string {
  const text = formatValue(language, value);
  return unit === "" ? text : `${text} ${unit}`;
}

/**
 * How long, in our own words and at most two units: "2 d 3 h", "3 h 20 min", "5 min", "under a
 * minute". A length that is not a finite number of milliseconds gives an en dash.
 */
export function formatDuration(language: string, ms: number): string {
  if (typeof ms !== "number" || !Number.isFinite(ms) || ms < 0) return DASH;
  const t = messagesFor(language).cards.history;
  const total = Math.floor(ms / MINUTE_MS) * MINUTE_MS;
  if (total < MINUTE_MS) return t.underMinute;
  const days = Math.floor(total / DAY_MS);
  const hours = Math.floor((total % DAY_MS) / HOUR_MS);
  const minutes = Math.floor((total % HOUR_MS) / MINUTE_MS);
  const parts: string[] = [];
  if (days > 0) {
    parts.push(t.daysLong(days));
    if (hours > 0) parts.push(t.hoursLong(hours));
  } else if (hours > 0) {
    parts.push(t.hoursLong(hours));
    if (minutes > 0) parts.push(t.minutesLong(minutes));
  } else {
    parts.push(t.minutesLong(minutes));
  }
  return parts.join(" ");
}

const dayFormats = new Map<string, Intl.DateTimeFormat>();
const dayYearFormats = new Map<string, Intl.DateTimeFormat>();
const clockFormats = new Map<string, Intl.DateTimeFormat>();

/** A formatter for these fields in the language and the zone; a zone that is not accepted is ignored. */
function formatFor(
  cache: Map<string, Intl.DateTimeFormat>,
  language: string,
  zone: string | undefined,
  fields: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat {
  const lang = languageOf(language);
  const key = `${lang}:${zone ?? ""}`;
  let format = cache.get(key);
  if (format === undefined) {
    try {
      format = new Intl.DateTimeFormat(
        lang,
        zone === undefined ? fields : { ...fields, timeZone: zone },
      );
    } catch {
      format = new Intl.DateTimeFormat(lang, fields);
    }
    cache.set(key, format);
  }
  return format;
}

const isTime = (ms: unknown): ms is number =>
  typeof ms === "number" && Number.isFinite(ms) && !Number.isNaN(new Date(ms).getTime());

const yearFormats = new Map<string, Intl.DateTimeFormat>();

/**
 * "Mon 28 Dec": the day of a moment in the zone (the calendar of the browser without one). The year
 * is added ("Mon 28 Dec 2025") unless `now`, the time of Home Assistant, is known and in the same
 * year: without a clock "this year" is not known either.
 */
export function formatDay(
  language: string,
  ms: number,
  zone?: string,
  now?: number | null,
): string {
  if (!isTime(ms)) return DASH;
  const yearOf = (at: number): string =>
    formatFor(yearFormats, language, zone, { year: "numeric" }).format(new Date(at));
  const sameYear = isTime(now) && yearOf(now) === yearOf(ms);
  const fields = sameYear
    ? ({ weekday: "short", day: "numeric", month: "short" } as const)
    : ({ weekday: "short", day: "numeric", month: "short", year: "numeric" } as const);
  return formatFor(sameYear ? dayFormats : dayYearFormats, language, zone, fields).format(
    new Date(ms),
  );
}

/** "09:12": the time of day of a moment in the zone. */
export function formatTime(language: string, ms: number, zone?: string): string {
  if (!isTime(ms)) return DASH;
  const fields = { hour: "2-digit", minute: "2-digit" } as const;
  return formatFor(clockFormats, language, zone, fields).format(new Date(ms));
}
