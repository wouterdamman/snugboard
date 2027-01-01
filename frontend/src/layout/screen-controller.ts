// Follows the width of the panel element and the choice of this device (contract 1.8, section 1).
import type { ReactiveController, ReactiveControllerHost } from "lit";
import { readScreenChoice, watchScreenChoice, writeScreenChoice } from "./device-store.ts";
import {
  parseScreenChoice,
  type ScreenChoice,
  type ScreenType,
  SETTLE_MARGIN,
  screenTypeFor,
  settleScreenType,
} from "./screen.ts";

/** From these widths Home has two and three columns (contract 3.2), with text of the normal size. */
const TWO_COLUMNS = 760;
const THREE_COLUMNS = 1100;

export interface ScreenControllerOptions {
  /**
   * Keep the choice on this device and follow other tabs (default). The demo passes false: its
   * address is the choice and nothing is stored.
   */
  readonly persist?: boolean;
}

export class ScreenController implements ReactiveController {
  private readonly host: ReactiveControllerHost & HTMLElement;
  private readonly persist: boolean;
  private detected: ScreenType = "phone";
  private current: ScreenChoice = "auto";
  private room = 0;
  private stopObserving: (() => void) | null = null;
  private stopWatching: (() => void) | null = null;

  constructor(host: ReactiveControllerHost & HTMLElement, options: ScreenControllerOptions = {}) {
    this.host = host;
    this.persist = options.persist !== false;
    host.addController(this);
  }

  /** What the layout uses: the choice, or the type of the width when the choice is `auto`. */
  get screen(): ScreenType {
    return this.current === "auto" ? this.detected : this.current;
  }

  /** So many columns Home has room for (contract 3.2), also with the sidebar of Home Assistant. */
  columns(textScale = 1): 1 | 2 | 3 {
    const room = this.screen === "phone" ? 0 : this.room / textScale;
    return room >= THREE_COLUMNS ? 3 : room >= TWO_COLUMNS ? 2 : 1;
  }

  get choice(): ScreenChoice {
    return this.current;
  }

  /** Changes the choice and, unless this controller does not persist, keeps it on this device. */
  setChoice(choice: ScreenChoice): void {
    const next = parseScreenChoice(choice);
    if (this.persist) writeScreenChoice(next);
    this.apply(next);
  }

  hostConnected(): void {
    if (this.persist) {
      this.apply(readScreenChoice());
      this.stopWatching = watchScreenChoice((choice) => this.apply(choice));
    }
    this.measure(true);
    // The width of the panel element, not of the window: Home Assistant's sidebar takes room.
    // Without ResizeObserver the window's resize event is the best there is.
    if (typeof ResizeObserver === "function") {
      const observer = new ResizeObserver(() => this.measure(false));
      observer.observe(this.host);
      this.stopObserving = () => observer.disconnect();
    } else {
      const onResize = () => this.measure(false);
      window.addEventListener("resize", onResize);
      this.stopObserving = () => window.removeEventListener("resize", onResize);
    }
  }

  hostDisconnected(): void {
    this.stopObserving?.();
    this.stopWatching?.();
    this.stopObserving = null;
    this.stopWatching = null;
  }

  private apply(choice: ScreenChoice): void {
    if (choice === this.current) return;
    this.current = choice;
    this.host.requestUpdate();
  }

  private measure(first: boolean): void {
    const width = this.host.getBoundingClientRect().width;
    // A width of 0 means the element is hidden: keep what we know until it has a size.
    if (!(width > 0)) return;
    const next = first
      ? screenTypeFor(width)
      : settleScreenType(this.detected, width, SETTLE_MARGIN);
    // The same band as for the kind of screen: a scroll bar that comes and goes changes nothing.
    const moved = first || Math.abs(width - this.room) >= SETTLE_MARGIN;
    if (moved) this.room = width;
    const same = next === this.detected;
    this.detected = next;
    if (!same || moved) this.host.requestUpdate();
  }
}
