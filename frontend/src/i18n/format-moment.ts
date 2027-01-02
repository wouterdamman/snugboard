// Dates and times that Home Assistant reports as text (a timestamp sensor, a button, a scene, a date,
// a time, an input_datetime). Parsing is strict: only a complete ISO form is a moment, and anything
// else (a different shape, a month 13, "2026-02-30", a year of six digits) is null, so the caller
// keeps the text. No `Date.parse` of free text, which each browser reads in its own way.
import { languageOf } from "./first.ts";
import { formatDateTime } from "./format-date.ts";

const MAX_INPUT = 40;
const MIN_YEAR = 1000;

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME = /^(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,6})?$/;
const WALL = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})$/;
const INSTANT =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,6}))?(?:Z|([+-])(\d{2}):(\d{2}))$/;

function leap(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

/** UTC midnight of a real calendar day, or null: "2026-02-30" is not a day. */
function dayOf(year: number, month: number, day: number): number | null {
  if (year < MIN_YEAR || month < 1 || month > 12 || day < 1) return null;
  const length = [31, leap(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1] ?? 0;
  if (day > length) return null;
  return Date.UTC(year, month - 1, day);
}

function secondsOf(hour: number, minute: number, second: number): number | null {
  return hour > 23 || minute > 59 || second > 59 ? null : hour * 3600 + minute * 60 + second;
}

/** "2026-12-28" as UTC midnight of that day. A date has no zone, so it is shown in UTC. */
export function parseIsoDate(text: string): number | null {
  if (typeof text !== "string" || text.length > MAX_INPUT) return null;
  const m = DATE.exec(text);
  return m === null ? null : dayOf(Number(m[1]), Number(m[2]), Number(m[3]));
}

/** "14:30:00" as seconds since midnight. */
export function parseIsoTime(text: string): number | null {
  if (typeof text !== "string" || text.length > MAX_INPUT) return null;
  const m = TIME.exec(text);
  return m === null ? null : secondsOf(Number(m[1]), Number(m[2]), Number(m[3]));
}

/** A complete ISO moment with `Z` or an offset: "2026-12-28T10:00:00+00:00". Milliseconds since 1970. */
export function parseIsoInstant(text: string): number | null {
  if (typeof text !== "string" || text.length > MAX_INPUT) return null;
  const m = INSTANT.exec(text);
  if (m === null) return null;
  const day = dayOf(Number(m[1]), Number(m[2]), Number(m[3]));
  const seconds = secondsOf(Number(m[4]), Number(m[5]), Number(m[6]));
  if (day === null || seconds === null) return null;
  let offset = 0;
  if (m[8] !== undefined) {
    const hours = Number(m[9]);
    const minutes = Number(m[10]);
    if (hours > 23 || minutes > 59) return null;
    offset = (m[8] === "-" ? -1 : 1) * (hours * 60 + minutes) * 60_000;
  }
  const fraction = m[7] === undefined ? 0 : Number(m[7].padEnd(3, "0").slice(0, 3));
  return day + seconds * 1000 + fraction - offset;
}

/** The wall clock of Home Assistant, "2026-12-28 07:30:00": no zone, shown as it is. */
export function parseWallClock(text: string): number | null {
  if (typeof text !== "string" || text.length > MAX_INPUT) return null;
  const m = WALL.exec(text);
  if (m === null) return null;
  const day = parseIsoDate(m[1] as string);
  const seconds = parseIsoTime(m[2] as string);
  return day === null || seconds === null ? null : day + seconds * 1000;
}

const dateFormats = new Map<string, Intl.DateTimeFormat>();
const timeFormats = new Map<string, Intl.DateTimeFormat>();

/** A day, in the language of the page. */
export function formatDate(language: string, utcMidnight: number): string {
  const lang = languageOf(language);
  let format = dateFormats.get(lang);
  if (format === undefined) {
    format = new Intl.DateTimeFormat(lang, {
      year: "numeric",
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });
    dateFormats.set(lang, format);
  }
  return format.format(new Date(utcMidnight));
}

/** A time of day from seconds since midnight, in the language of the page. */
export function formatTimeOfDay(language: string, seconds: number): string {
  const lang = languageOf(language);
  let format = timeFormats.get(lang);
  if (format === undefined) {
    format = new Intl.DateTimeFormat(lang, { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
    timeFormats.set(lang, format);
  }
  return format.format(new Date(seconds * 1000));
}

/** A moment of the wall clock: the same digits as reported, in the language of the page. */
export function formatWallClock(language: string, ms: number): string {
  return formatDateTime(language, ms, "UTC");
}
