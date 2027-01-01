// The screen type (contract 1.8, section 1): phone, tablet or desktop, from the width of the panel.
// Pure functions only; the controller that watches the width is in screen-controller.ts.
import { breakpoint, widest } from "../design/first-scales.ts";

export type ScreenType = "phone" | "tablet" | "desktop";
/** What a person can choose for this device. `auto` follows the width. */
export type ScreenChoice = "auto" | ScreenType;

export const SCREEN_TYPES: readonly ScreenType[] = ["phone", "tablet", "desktop"];
export const SCREEN_CHOICES: readonly ScreenChoice[] = ["auto", ...SCREEN_TYPES];

/**
 * Below 600 a phone, below 1024 a tablet, else a desktop (the breakpoints are tokens). A width that
 * is not a number, or not known yet (0), is a phone: the arrangement that fits everywhere.
 */
export function screenTypeFor(width: number): ScreenType {
  if (!(width > 0)) return "phone";
  if (width < breakpoint.tablet) return "phone";
  if (width < breakpoint.desktop) return "tablet";
  return "desktop";
}

/**
 * The choice from anything at all (browser storage, an address). Anything but the four words is
 * `auto`. The list is searched with `includes`, so `__proto__` and friends are just unknown words.
 */
export function parseScreenChoice(value: unknown): ScreenChoice {
  return typeof value === "string" && (SCREEN_CHOICES as readonly string[]).includes(value)
    ? (value as ScreenChoice)
    : "auto";
}

/**
 * A scroll bar that comes and goes changes the width by its own width, which can move the width
 * over a border and back again for ever. So the type changes only when the new width is at least
 * `margin` beyond the border; inside that band the current type stays.
 */
export function settleScreenType(current: ScreenType, width: number, margin: number): ScreenType {
  const next = screenTypeFor(width);
  if (next === current) return current;
  return screenTypeFor(width - margin) === next && screenTypeFor(width + margin) === next
    ? next
    : current;
}

/** From this width Home can have two columns, with text of the normal size. */
export const TWO_COLUMNS = 900;

/** The band around a border: wider than any scroll bar. */
export const SETTLE_MARGIN = widest;
