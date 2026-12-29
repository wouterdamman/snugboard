// "3 minutes ago" (contract 1.3, section 10). A file of its own, because its words are not in the
// first load; see format.ts for numbers and dates.
import { DASH } from "./format.ts";
import { languageOf, messagesFor } from "./index.ts";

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

const MINUTE_S = 60;

/**
 * How long a stretch is, in our own words and in one unit, rounded down: "45 minutes", "3 hours",
 * "2 days". Null under a minute, and for anything that is not a finite, positive length: a caller
 * says nothing then. Own words only: `Intl.NumberFormat` with units and `Intl.DurationFormat` are
 * newer than the floor.
 */
export function formatSpan(language: string, ms: number): string | null {
  if (typeof ms !== "number" || !Number.isFinite(ms)) return null;
  const seconds = ms / 1000;
  if (seconds < MINUTE_S) return null;
  const words = messagesFor(language).relative;
  if (seconds < 3600) return words.spanMinutes(Math.floor(seconds / MINUTE_S));
  if (seconds < 86_400) return words.spanHours(Math.floor(seconds / 3600));
  return words.spanDays(Math.floor(seconds / 86_400));
}

const momentFormats = new Map<string, Intl.DateTimeFormat>();
const momentFormatsWithYear = new Map<string, Intl.DateTimeFormat>();

/**
 * A moment on its own: "29 Dec, 09:12", in the zone of the browser. The year is left out only when
 * `now`, the time of Home Assistant, is known and the moment is in the same year; with no `now`
 * "this year" is not known either, so the year is always said ("29 Dec 2025, 09:12"). An en dash for
 * a value that is not a time.
 */
export function formatMoment(language: string, ms: number, now?: number | null): string {
  if (typeof ms !== "number" || !Number.isFinite(ms) || Number.isNaN(new Date(ms).getTime())) {
    return DASH;
  }
  const lang = languageOf(language);
  const sameYear =
    typeof now === "number" &&
    Number.isFinite(now) &&
    !Number.isNaN(new Date(now).getTime()) &&
    new Date(now).getFullYear() === new Date(ms).getFullYear();
  const cache = sameYear ? momentFormats : momentFormatsWithYear;
  let format = cache.get(lang);
  if (format === undefined) {
    format = new Intl.DateTimeFormat(lang, {
      ...(sameYear ? {} : { year: "numeric" }),
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
    cache.set(lang, format);
  }
  return format.format(new Date(ms));
}
