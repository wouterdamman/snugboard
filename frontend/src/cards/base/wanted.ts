// The "wanted value" of a plus and a minus, and of a choice (contract 1.4 to 1.7, section 2). Quick
// taps are added up and sent once, 600 ms after the last, and after the call that is still running.
// What waits is shown apart from the reported value, as a choice ("Set to 21.5"), and never replaces
// it: the card never draws what it expects (T14). A press is not lost in silence: only the card drops
// it, and says so, when what is reported makes it impossible.
import type { DeliberateOrigin } from "./deliberate-dialog.ts";

export const WANTED_DELAY_MS = 600;

export interface WantedLimits {
  readonly min: number;
  readonly max: number;
}

/** The card. `busy`: a call is running, and it starts no other. */
export interface WantedHost {
  readonly busy: boolean;
  requestUpdate(): void;
}

export type WantedSend<T> = (value: T, origin: DeliberateOrigin) => Promise<unknown> | undefined;

export class WantedValue<T = number> {
  /** What waits or is on its way, or null. */
  value: T | null = null;
  /** Runs until it is sent. */
  timer: ReturnType<typeof setTimeout> | undefined;
  private origin: DeliberateOrigin = {};

  private readonly host: WantedHost;
  private readonly send: WantedSend<T>;
  private readonly delayMs: number;

  constructor(host: WantedHost, send: WantedSend<T>, delayMs: number = WANTED_DELAY_MS) {
    this.host = host;
    this.send = send;
    this.delayMs = delayMs;
  }

  set(value: T, origin: DeliberateOrigin): void {
    this.value = value;
    this.origin = origin;
    this.later();
    this.host.requestUpdate();
  }

  /**
   * Adds `delta` to the number that waits, or to `base` (the reported one) when none waits, keeps
   * it between the limits and restarts the timer.
   */
  add(
    this: WantedValue<number>,
    base: number,
    delta: number,
    limits: WantedLimits,
    origin: DeliberateOrigin,
  ): void {
    const next = Math.min(limits.max, Math.max(limits.min, (this.value ?? base) + delta));
    if (Number.isFinite(base + delta)) this.set(Math.round(next * 1000) / 1000, origin);
  }

  private later(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => (this.host.busy ? this.later() : this.flush()), this.delayMs);
  }

  /** Sends what waits, now. */
  flush(): void {
    if (this.timer === undefined) return;
    this.stop();
    // Another press while this one is on its way waits for its own turn.
    const done = () => {
      if (this.timer === undefined) this.discard();
    };
    const running = this.send(this.value as T, this.origin);
    if (running === undefined) done();
    else running.then(done, done);
  }

  private stop(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
  }

  discard(): void {
    this.stop();
    this.value = null;
    this.host.requestUpdate();
  }
}
