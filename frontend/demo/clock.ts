// Time for the demo source. The page uses the real clock; tests use the manual
// clock, so nothing waits. The real clock is the one of the panel.
import type { Clock } from "./types.ts";

export interface ManualClock extends Clock {
  /**
   * Moves the time forward by `ms` and runs every timer that falls due in that
   * span, in order of due time (then order of creation), synchronously.
   */
  advance(ms: number): void;
  /** Moves the time forward and runs nothing, as a device that sleeps. The next `advance` does. */
  sleep(ms: number): void;
}

export { systemClock } from "../src/home/ha/clock.ts";

interface PendingTimer {
  readonly due: number;
  readonly order: number;
  readonly callback: () => void;
}

/** A clock that only moves when a test calls `advance`. Times are in milliseconds. */
export function createManualClock(start: number): ManualClock {
  let time = start;
  let counter = 0;
  const pending = new Map<number, PendingTimer>();
  return {
    now: () => time,
    setTimeout(callback, ms) {
      counter += 1;
      pending.set(counter, { due: time + Math.max(0, ms), order: counter, callback });
      return counter;
    },
    clearTimeout(handle) {
      pending.delete(handle as number);
    },
    advance(ms) {
      if (!(ms >= 0)) throw new RangeError("advance needs a time of zero or more");
      const target = time + ms;
      for (;;) {
        let nextKey: number | undefined;
        let next: PendingTimer | undefined;
        for (const [key, timer] of pending) {
          if (timer.due > target) continue;
          if (
            next === undefined ||
            timer.due < next.due ||
            (timer.due === next.due && timer.order < next.order)
          ) {
            nextKey = key;
            next = timer;
          }
        }
        if (next === undefined || nextKey === undefined) break;
        pending.delete(nextKey);
        time = Math.max(time, next.due);
        // floor-ok: callback is a field of our own fake clock
        next.callback();
      }
      time = target;
    },
    sleep(ms) {
      if (!(ms >= 0)) throw new RangeError("sleep needs a time of zero or more");
      time += ms;
    },
  };
}
