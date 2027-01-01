// What a person was about to press, and what has the focus, when things of a page change places
// (decision 0024). In the first load: the home needs it too.
import type { ReactiveController, ReactiveControllerHost } from "lit";
import type { HomeSnapshot } from "../home/types.ts";

/** A page that shows a home. */
export type PlaceHost = ReactiveControllerHost &
  HTMLElement & { readonly home?: HomeSnapshot | undefined };

/** As long as the confirmation of a lock waits (`CONFIRM_DELAY_MS`): time to see that things moved. */
export const MOVED_MS = 800;

/** The element that has the focus now, also inside shadow roots. For giving the focus back. */
export function deepActiveElement(): HTMLElement | null {
  let active: Element | null = document.activeElement;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  return active instanceof HTMLElement ? active : null;
}

export class KeepPlace implements ReactiveController {
  private focus: HTMLElement | null = null;
  private things: readonly Element[] = [];
  /** What moves things: the size of the text, the words next to signs, and the invitation to the setup. */
  private size = "";
  private shut: HTMLElement | null = null;
  private moved: ReturnType<typeof setTimeout> | undefined;
  protected readonly host: PlaceHost;
  private readonly selector: string;
  private readonly area: () => HTMLElement | null;
  private readonly onGone: () => void;

  /**
   * `selector` finds the things, `area` is what takes no press for a moment, and `onGone` is called
   * when the thing with the focus is gone, for example because its room was hidden.
   */
  constructor(
    host: PlaceHost,
    selector: string,
    area: () => HTMLElement | null,
    onGone: () => void,
  ) {
    this.host = host;
    this.selector = selector;
    this.area = area;
    this.onGone = onGone;
    host.addController(this);
  }

  hostUpdate(): void {
    this.focus = deepActiveElement();
  }

  /**
   * When things changed places, or got another size because the look of a person arrived, the page takes no press for a moment: a finger on its way to one
   * thing must not operate another. Only pointers: the keyboard and scrolling go on, and the focus
   * stays on the thing that had it. A browser takes it away from an element that moves.
   */
  hostUpdated(): void {
    const held = this.focus;
    this.focus = null;
    if (held !== null && held !== deepActiveElement()) {
      if (held.isConnected) held.focus({ preventScroll: true });
      else this.onGone();
    }
    const before = this.things;
    this.things = Array.from(this.host.shadowRoot?.querySelectorAll(this.selector) ?? []);
    const settings = this.host.home?.settings;
    const size = `${[settings?.look.textScale, settings?.look.wishes, settings?.setup]}`;
    const same = size === this.size;
    this.size = size;
    if (before.length === 0) return;
    if (same && before.every((thing, at) => thing === this.things[at])) return;
    this.release();
    this.shut = this.area();
    this.press("none");
    this.moved = setTimeout(this.release, MOVED_MS);
  }

  hostDisconnected(): void {
    this.things = [];
    this.release();
  }

  private press(events: "none" | ""): void {
    const style = this.shut?.style;
    if (!style) return;
    style.pointerEvents = events;
    // For what takes presses by itself inside something that takes none: the lamp of a room tile.
    style.setProperty("--press", events);
  }

  private readonly release = (): void => {
    clearTimeout(this.moved);
    this.press("");
    this.shut = null;
  };
}
