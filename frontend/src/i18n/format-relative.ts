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
