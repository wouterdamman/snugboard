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

/** As long as the confirmation of a lock waits (`CONFIRM_DELAY_MS`): time to see that things moved. */
export const MOVED_MS = 800;

export interface QuietEnvironment {
  /** Milliseconds of a clock that is never set back. */
  now(): number;
  readonly timer: Pick<MinuteTimer, "subscribe">;
}

export class QuietOrder implements ReactiveController {
  private lastUse = 0;
  private cells: readonly Element[] = [];
  private moved: ReturnType<typeof setTimeout> | undefined;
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
    this.cells = [];
    this.release();
  }

  /**
   * When cards changed places, by the quiet order, an alarm or a thing that came or went, the page
   * takes no press for a moment: a finger on its way to one thing must not operate another
   * (decision 0024). Only pointers: the focus, the keyboard and scrolling go on.
   */
  hostUpdated(): void {
    const before = this.cells;
    this.cells = Array.from(this.host.shadowRoot?.querySelectorAll("snugboard-lazy-cell") ?? []);
    if (before.every((cell, at) => cell === this.cells[at])) return;
    clearTimeout(this.moved);
    this.host.style.pointerEvents = "none";
    this.moved = setTimeout(this.release, MOVED_MS);
  }

  private readonly release = (): void => {
    clearTimeout(this.moved);
    this.host.style.pointerEvents = "";
  };

  private readonly used = (): void => {
    this.lastUse = this.env.now();
  };

  private readonly tick = (): void => {
    if (this.env.now() - this.lastUse < QUIET_MS) return;
    if (this.blocked() || this.focusIsHere() || this.dialogIsOpen()) return;
    this.lastUse = this.env.now();
    this.again();
  };

  /**
   * Whoever has the focus in the page keeps their place, however it came there: a screen reader, a
   * switch or a voice moves it without a key that the page sees, and a card that moves loses it.
   */
  private focusIsHere(): boolean {
    return (this.host.shadowRoot?.activeElement ?? null) !== null;
  }

  private dialogIsOpen(): boolean {
    const root = this.host.getRootNode() as Document | ShadowRoot;
    return Array.from(root.querySelectorAll(DIALOGS)).some(
      (element) => element.shadowRoot?.querySelector("dialog[open]") != null,
    );
  }
}
