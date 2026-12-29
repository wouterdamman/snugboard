// Puts the things of a page in order again when nobody touched the page for a while (decision
// 0021). Without it a tablet on a wall, which never closes its page, keeps a door that was shut
// days ago under "Needs attention". One helper for every page that keeps things in their place.
import type { ReactiveController, ReactiveControllerHost } from "lit";
import { type MinuteTimer, minuteTimer } from "../cards/base/minute.ts";

/** Longer than any call of ours takes, so no action can be waiting when the order changes. */
export const QUIET_MS = 5 * 60_000;

const USE = ["pointerdown", "pointermove", "touchstart", "wheel", "keydown", "scroll"] as const;
const DIALOGS = "snugboard-deliberate-dialog, snugboard-history-dialog";
const LISTEN = { capture: true, passive: true } as const;

export interface QuietEnvironment {
  /** Milliseconds of a clock that is never set back. */
  now(): number;
  readonly timer: Pick<MinuteTimer, "subscribe">;
}

export class QuietOrder implements ReactiveController {
  private lastUse = 0;
  private lastWasKey = false;
  private stop: (() => void) | null = null;
  private readonly host: ReactiveControllerHost & HTMLElement;
  private readonly again: () => void;
  private readonly blocked: () => boolean;
  private readonly env: QuietEnvironment;

  /**
   * `again` makes the order again. `blocked` is true while the order must stay: with old data now,
   * and with the pencil in phase 2.
   */
  constructor(
    host: ReactiveControllerHost & HTMLElement,
    again: () => void,
    blocked: () => boolean,
    env: QuietEnvironment = { now: () => performance.now(), timer: minuteTimer },
  ) {
    this.host = host;
    this.again = again;
    this.blocked = blocked;
    this.env = env;
    host.addController(this);
  }

  hostConnected(): void {
    this.lastUse = this.env.now();
    for (const name of USE) document.addEventListener(name, this.used, LISTEN);
    // floor-ok: subscribe is our own method of the minute timer, not the browser one
    this.stop = this.env.timer.subscribe(this.tick);
  }

  hostDisconnected(): void {
    for (const name of USE) document.removeEventListener(name, this.used, LISTEN);
    this.stop?.();
    this.stop = null;
  }

  private readonly used = (event: Event): void => {
    this.lastUse = this.env.now();
    if (event.type === "keydown") this.lastWasKey = true;
    else if (event.type === "pointerdown" || event.type === "touchstart") this.lastWasKey = false;
  };

  private readonly tick = (): void => {
    if (this.env.now() - this.lastUse < QUIET_MS) return;
    if (this.blocked() || this.keyboardIsHere() || this.dialogIsOpen()) return;
    this.lastUse = this.env.now();
    this.again();
  };

  /** A person with a keyboard keeps their place. A tap leaves its focus behind; that one does not count. */
  private keyboardIsHere(): boolean {
    return this.lastWasKey && (this.host.shadowRoot?.activeElement ?? null) !== null;
  }

  private dialogIsOpen(): boolean {
    const root = this.host.getRootNode() as Document | ShadowRoot;
    return Array.from(root.querySelectorAll(DIALOGS)).some(
      (element) => element.shadowRoot?.querySelector("dialog[open]") != null,
    );
  }
}
