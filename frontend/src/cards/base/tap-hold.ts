// Tap and hold (contract 1.3, section 5). A tap is the browser's own `click`, so a mouse, a
// finger, Enter and Space all do it. A hold is only ever a second way to something that also has
// a visible control: it does nothing but click that control. This file imports no source and
// no action, so a hold has no way to call a service (a unit test reads this file to prove it),
// and an info or history control, which only sends an event, never calls one.

/** How long a pointer must stay down for a hold, in milliseconds. */
export const HOLD_MS = 500;
/** A pointer that moves farther than this is a scroll or a drag, not a hold. */
export const HOLD_MOVE_PX = 10;
/** How long after the pointer went up the click that ends a hold is waited for. */
const SWALLOW_MS = 1000;

/** The part of a pointer event that is used. */
export interface PressPoint {
  readonly clientX: number;
  readonly clientY: number;
  readonly button?: number;
  readonly isPrimary?: boolean;
}

export interface TapHold {
  onPointerDown(event: PressPoint): void;
  onPointerMove(event: PressPoint): void;
  onPointerUp(): void;
  onPointerCancel(): void;
  /**
   * For the click handler of the card: true when this click is the end of a hold and must be
   * ignored. The click that the hold itself makes on the visible control is not swallowed.
   */
  swallowClick(): boolean;
  /** For `contextmenu`: a hold must not open the menu of the browser. */
  onContextMenu(event: { preventDefault(): void }): void;
  dispose(): void;
}

/** A control that is disabled, in either way, does not take a hold. */
function canClick(control: HTMLElement | null): control is HTMLElement {
  return (
    control !== null &&
    control.isConnected &&
    control.getAttribute("aria-disabled") !== "true" &&
    !control.hasAttribute("disabled")
  );
}

export function createTapHold(options: {
  /** The visible control that a hold stands in for. A hold only ever does `click()` on it. */
  readonly control: () => HTMLElement | null;
  readonly holdMs?: number;
}): TapHold {
  const holdMs = options.holdMs ?? HOLD_MS;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let expiry: ReturnType<typeof setTimeout> | undefined;
  let start: { x: number; y: number } | null = null;
  let swallow = false;

  const stop = () => {
    clearTimeout(timer);
    timer = undefined;
    start = null;
  };
  const forget = () => {
    clearTimeout(expiry);
    expiry = undefined;
    swallow = false;
  };

  return {
    onPointerDown(event) {
      stop();
      forget();
      // Only the primary pointer, and only the main button (a mouse): not a second finger.
      if (event.isPrimary === false || (event.button !== undefined && event.button !== 0)) return;
      start = { x: event.clientX, y: event.clientY };
      timer = setTimeout(() => {
        timer = undefined;
        const control = options.control();
        if (!canClick(control)) return;
        control.click();
        // After the click above, so that this one is not swallowed: the one that ends the press is.
        swallow = true;
      }, holdMs);
    },
    onPointerMove(event) {
      if (start === null) return;
      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > HOLD_MOVE_PX) stop();
    },
    onPointerUp() {
      stop();
      // The click of this press follows at once. If none comes, a later tap must still work.
      if (swallow) expiry = setTimeout(forget, SWALLOW_MS);
    },
    onPointerCancel() {
      stop();
      forget();
    },
    swallowClick() {
      const was = swallow;
      forget();
      return was;
    },
    onContextMenu(event) {
      if (swallow || timer !== undefined) event.preventDefault();
    },
    dispose() {
      stop();
      forget();
    },
  };
}
