// The "wanted value" of a plus and a minus (contract 1.4 to 1.7, section 2). Quick taps are added
// up and sent once, 600 ms after the last. The number that waits is shown apart from the reported
// one, as a choice ("Set to 21.5"), and never replaces it. It is dropped when the item changes, the
// data is not live, or the card leaves the page: the card never draws what it expects (T14).
import type { ReactiveController, ReactiveControllerHost } from "lit";
import type { DeliberateOrigin } from "./deliberate-dialog.ts";

export const WANTED_DELAY_MS = 600;

export interface WantedLimits {
  readonly min: number;
  readonly max: number;
}

export type WantedSend = (value: number, origin: DeliberateOrigin) => Promise<unknown> | undefined;

export class WantedValue implements ReactiveController {
  /** The number that waits, or null. */
  value: number | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private sending = false;
  private origin: DeliberateOrigin = {};

  private readonly host: ReactiveControllerHost;
  private readonly send: WantedSend;
  private readonly delayMs: number;

  constructor(host: ReactiveControllerHost, send: WantedSend, delayMs: number = WANTED_DELAY_MS) {
    this.host = host;
    this.send = send;
    this.delayMs = delayMs;
    host.addController(this);
  }

  hostDisconnected(): void {
    this.discard(false);
  }

  /**
   * Adds `delta` to the number that waits, or to `base` (the reported one) when none waits, keeps
   * it between the limits and restarts the timer. Does nothing while a send is running.
   */
  add(base: number, delta: number, limits: WantedLimits, origin: DeliberateOrigin): void {
    if (this.sending || !Number.isFinite(base) || !Number.isFinite(delta)) return;
    const next = (this.value ?? base) + delta;
    this.value = Math.round(Math.min(limits.max, Math.max(limits.min, next)) * 1000) / 1000;
    this.origin = origin;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), this.delayMs);
    this.host.requestUpdate();
  }

  private flush(): void {
    this.timer = undefined;
    const value = this.value;
    if (value === null) return;
    this.sending = true;
    const done = () => {
      this.sending = false;
      this.discard(true);
    };
    const running = this.send(value, this.origin);
    if (running === undefined) done();
    else running.then(done, done);
  }

  /** Forgets the number and the timer. `update` asks the card to draw again. */
  discard(update = true): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.sending = false;
    if (this.value === null) return;
    this.value = null;
    if (update) this.host.requestUpdate();
  }
}
