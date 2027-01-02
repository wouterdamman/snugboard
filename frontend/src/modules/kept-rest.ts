// When the tablet on the wall goes to rest (docs/contracts/3.3e-rest.md, section 1). It belongs to the device and not
// to a person: a phone of the same user never rests. The lint (scripts/html-sinks-lib.mjs) allows browser storage here
// with this one key. What it holds is read as hostile input. Blocked, full or missing storage never throws.

export interface RestTimes {
  readonly on: boolean;
  /** So many minutes without a touch, by day and at night. */
  readonly day: number;
  readonly night: number;
  /** When the night begins and ends, in minutes after midnight on the clock of Home Assistant. */
  readonly from: number;
  readonly to: number;
}

export const REST: RestTimes = { on: false, day: 5, night: 1.5, from: 21 * 60, to: 6 * 60 + 30 };

/**
 * What can be chosen, in minutes. An action that a person started is over before the shortest time is: a unit test
 * compares it with the longest that one can take. So a tablet never rests over an action that is on its way.
 */
export const DAY_CHOICES = [1, 2, 5, 10, 15, 30, 60] as const;
export const NIGHT_CHOICES = [0.5, 1, 1.5, 2, 5, 10, 30] as const;

const between = (value: unknown, least: number, most: number, normal: number) =>
  typeof value === "number" && value >= least && value <= most ? value : normal;

/** What a text of the storage says, with the normal value for everything that is not right. */
export function restTimes(text: unknown): RestTimes {
  let kept: Partial<Record<keyof RestTimes, unknown>> = {};
  try {
    kept = Object(JSON.parse(String(text)));
  } catch {
    // Nothing that we wrote.
  }
  const minute = (value: unknown, normal: number) =>
    Math.floor(between(value, 0, 24 * 60 - 1, normal));
  return {
    on: kept.on === true,
    day: between(kept.day, 1, 60, REST.day),
    night: between(kept.night, 0.5, 30, REST.night),
    from: minute(kept.from, REST.from),
    to: minute(kept.to, REST.to),
  };
}

export function readRest(): RestTimes {
  try {
    return restTimes(localStorage.getItem("snugboard.rest"));
  } catch {
    return REST;
  }
}

/** False: this browser keeps nothing. Then the page has to say so, because after a reload it is off again. */
export function keepRest(times: RestTimes): boolean {
  try {
    localStorage.setItem("snugboard.rest", JSON.stringify(times));
    return true;
  } catch {
    return false;
  }
}

/** Night goes over midnight when it begins later than it ends. The same time twice: it is never night. */
export const isNight = (minute: number, { from, to }: Pick<RestTimes, "from" | "to">): boolean =>
  from <= to ? minute >= from && minute < to : minute >= from || minute < to;
