// The time of Home Assistant, read from the `Date` header of `GET /api/` (contract 1.2, section 4).
// A tablet with a wrong clock must neither hide an age nor invent one (threat T15), so every age
// and the end of a history period use this clock. The header is a whole second, so the time is true
// to a second. Pure: the request itself is made by the source.
import { TIME_EARLIEST, TIME_LATEST } from "./settings.ts";

/**
 * The time in a `Date` header, in milliseconds, or null when it is not a valid date or is far
 * outside reason (before 2024 or from 2100). The text must be exactly what `toUTCString` writes for
 * the time it names ("Tue, 29 Dec 2026 09:12:00 GMT"), so a day that does not exist, a wrong weekday,
 * another format or something that is not text is not accepted.
 */
export function parseDateHeader(text: unknown): number | null {
  const at = Date.parse(text as string);
  return at >= TIME_EARLIEST && at < TIME_LATEST && new Date(at).toUTCString() === text ? at : null;
}
