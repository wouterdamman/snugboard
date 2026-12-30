// The wide form of a card: head at the left, controls at the right (decision 0017). One controller
// and one threshold for every card that has it. The card measures itself, because there are no
// container queries at our floor, and sets `data-wide` on its host through `dataset` (not
// `toggleAttribute`, which is Chrome 69, and the lint allows no setAttribute). The threshold is in em of the body text size token, so a
// person who doubles the text gets the narrow form, where nothing is beside anything else.
// Width only: the wide form changes the height and never the width, so this cannot loop. Without
// ResizeObserver the resize event of the window is the best there is (as in room-tile.ts).
import type { ReactiveController, ReactiveControllerHost } from "lit";

/** From this width, in em of the body text, a card has room for head and controls side by side. */
export const WIDE_MIN_EM = 28;

export class WideController implements ReactiveController {
  private stop: (() => void) | undefined;

  private readonly host: ReactiveControllerHost & HTMLElement;

  constructor(host: ReactiveControllerHost & HTMLElement) {
    this.host = host;
    host.addController(this);
  }

  hostConnected(): void {
    this.measure();
    if (typeof ResizeObserver === "function") {
      const observer = new ResizeObserver(() => this.measure());
      observer.observe(this.host);
      this.stop = () => observer.disconnect();
    } else {
      const onResize = () => this.measure();
      window.addEventListener("resize", onResize);
      this.stop = () => window.removeEventListener("resize", onResize);
    }
  }

  hostDisconnected(): void {
    this.stop?.();
    this.stop = undefined;
  }

  private measure(): void {
    const style = getComputedStyle(this.host);
    // The size and how much larger a person wants it: `calc(15px * 1.2)`.
    const size = (style.getPropertyValue("--sb-font-size-body").match(/[\d.]+/g) ?? [0]).reduce(
      (product: number, part) => product * Number(part),
      1,
    );
    const em = size > 0 ? size : Number.parseFloat(style.fontSize);
    const wide = this.host.getBoundingClientRect().width >= WIDE_MIN_EM * (em > 0 ? em : 16);
    if (wide) this.host.dataset.wide = "";
    else delete this.host.dataset.wide;
  }
}
