// Numbers, dates and "3 minutes ago" through the browser's own functions (contract 1.3, section
// 10). The language is always one of ours (`languageOf`), so a hostile `lang` cannot make `Intl`
// throw. Nothing here is built from data: a value that is not a finite number gives an en dash.
import { languageOf, messagesFor } from "./index.ts";

const DASH = "\u2013";

const numberFormats = new Map<string, Intl.NumberFormat>();
const dateFormats = new Map<string, Intl.DateTimeFormat>();

/** A number with a fixed count of digits after the point (0 to 4), in the language of the page. */
export function formatNumber(language: string, value: number, digits = 0): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return DASH;
  const fraction = Number.isInteger(digits) ? Math.min(4, Math.max(0, digits)) : 0;
  const lang = languageOf(language);
  const key = `${lang}:${fraction}`;
  let format = numberFormats.get(key);
  if (format === undefined) {
    format = new Intl.NumberFormat(lang, {
      minimumFractionDigits: fraction,
      maximumFractionDigits: fraction,
    });
    numberFormats.set(key, format);
  }
  return format.format(value);
}

/**
 * Date and time in explicit fields, because the `dateStyle` option is newer than the floor
 * (Chrome 76). `zone` is a time zone name; one that the browser does not know is ignored.
 */
export function formatDateTime(language: string, ms: number, zone?: string): string {
  if (typeof ms !== "number" || !Number.isFinite(ms) || Number.isNaN(new Date(ms).getTime())) {
    return DASH;
  }
  const lang = languageOf(language);
  const key = `${lang}:${zone ?? ""}`;
  let format = dateFormats.get(key);
  if (format === undefined) {
    const fields: Intl.DateTimeFormatOptions = {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    };
    try {
      format = new Intl.DateTimeFormat(
        lang,
        zone === undefined ? fields : { ...fields, timeZone: zone },
      );
    } catch {
      format = new Intl.DateTimeFormat(lang, fields);
    }
    dateFormats.set(key, format);
  }
  return format.format(new Date(ms));
}

type Unit = "minute" | "hour" | "day";

/** The largest unit that fits, rounded down: under 45 seconds is "now". Null for "now". */
function relativeParts(seconds: number): { unit: Unit; count: number } | null {
  const size = Math.abs(seconds);
  if (size < 45) return null;
  if (size < 3600) return { unit: "minute", count: Math.max(1, Math.floor(size / 60)) };
  if (size < 86_400) return { unit: "hour", count: Math.floor(size / 3600) };
  return { unit: "day", count: Math.floor(size / 86_400) };
}

/**
 * How long ago (or from now) a moment is, in words: "3 minutes ago", "in 2 hours", "just now".
 * `Intl.RelativeTimeFormat` is Chrome 71 and Safari 14, below the floor of Chrome 67 to 70, so
 * without it the words of `messages.relative` are used. Both give the same units.
 */
export function formatRelative(language: string, thenMs: number, nowMs: number): string {
  if (
    typeof thenMs !== "number" ||
    typeof nowMs !== "number" ||
    !Number.isFinite(thenMs) ||
    !Number.isFinite(nowMs)
  ) {
    return DASH;
  }
  const lang = languageOf(language);
  const messages = messagesFor(lang).relative;
  const seconds = (thenMs - nowMs) / 1000;
  const parts = relativeParts(seconds);
  if (parts === null) return messages.now;
  const future = seconds > 0;
  // floor-ok: Intl.RelativeTimeFormat is tested for on this line; without it the words of messages.relative are used
  if (typeof Intl.RelativeTimeFormat === "function") {
    try {
      // floor-ok: the line above checked that it exists
      return new Intl.RelativeTimeFormat(lang, { numeric: "always" }).format(
        future ? parts.count : -parts.count,
        parts.unit,
      );
    } catch {
      // fall through to our own words
    }
  }
  const words = { minute: messages.minutes, hour: messages.hours, day: messages.days }[parts.unit];
  return words(parts.count, future);
}
