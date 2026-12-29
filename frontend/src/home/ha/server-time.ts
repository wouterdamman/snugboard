// The time of Home Assistant, read from the `Date` header of `GET /api/` (contract 1.2, section 4).
// A tablet with a wrong clock must neither hide an age nor invent one (threat T15), so every age
// and the end of a history period use this clock. The header is a whole second, so the time is true
// to a second. Pure: the request itself is made by the source.
import {
  TIME_EARLIEST,
  TIME_LATEST,
  TIME_STATES_MARGIN_MS,
  TIME_STATES_QUIET_MS,
} from "./settings.ts";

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

/** The moment in a state record (ISO text), or null when it is not a time in the range of reason. */
function momentOf(value: unknown): number | null {
  const at = typeof value === "string" ? Date.parse(value) : Number.NaN;
  return at >= TIME_EARLIEST && at < TIME_LATEST ? at : null;
}

/**
 * The newest moment of change in the states that we have, or null when there are fewer than two
 * entities with a valid one. Home Assistant cannot have changed anything in the future of its own
 * clock, so this is a floor for its time. The rule against one liar: the SECOND newest moment is
 * used, so a single entity with a timestamp of its own (year 2099) cannot make a good header be
 * refused for ever; two such entities can, and then the time stays unknown (and is asked for ever
 * more slowly), which is the safe side. A moment out of range or not a time is not counted.
 */
export function newestMoment(states: unknown): number | null {
  if (typeof states !== "object" || states === null) return null;
  let newest = -Infinity;
  let second = -Infinity;
  for (const key of Object.keys(states)) {
    const record = (states as Record<string, unknown>)[key];
    if (typeof record !== "object" || record === null) continue;
    const entry = record as Record<string, unknown>;
    const changed = momentOf(entry.last_changed);
    const updated = momentOf(entry.last_updated);
    const at = changed === null ? updated : updated === null ? changed : Math.max(changed, updated);
    if (at === null) continue;
    if (at > newest) {
      second = newest;
      newest = at;
    } else if (at > second) {
      second = at;
    }
  }
  return second === -Infinity ? null : second;
}

/**
 * Whether a header can be true: not earlier than the newest state by more than the margin, and not
 * days later either. In a home that runs something changes every day (the sun alone does), and a
 * restart gives every state a new moment. Where nothing changed for a week the time stays unknown:
 * the cards then show moments and not ages.
 */
export function agreesWithStates(header: number, states: unknown): boolean {
  const floor = newestMoment(states);
  return (
    floor === null ||
    (header >= floor - TIME_STATES_MARGIN_MS && header <= floor + TIME_STATES_QUIET_MS)
  );
}
