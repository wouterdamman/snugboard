// Colours from data (contract 1.3, section 8, threat T09). A colour from a device
// (`rgb_color: [255, 120, 0]`) is hostile input: text such as `red; background:url(//x)` in a
// `style` could load a stranger's address. So a colour becomes three numbers first, and we write
// the text from those numbers ourselves. Nothing else is accepted: no names, no `rgb()` text, no
// alpha, no `var(`, no `;`.

export interface Rgb {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

const HEX = /^#(?:[0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/;

function channel(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 255) return null;
  return Math.round(value);
}

/**
 * Three numbers from 0 to 255 (a list as Home Assistant sends it, rounded to whole numbers),
 * or `#rgb` or `#rrggbb`. Anything else gives null.
 */
export function parseColor(value: unknown): Rgb | null {
  if (Array.isArray(value)) {
    if (value.length !== 3) return null;
    const [r, g, b] = [channel(value[0]), channel(value[1]), channel(value[2])];
    return r === null || g === null || b === null ? null : { r, g, b };
  }
  if (typeof value === "string" && value.length <= 7 && HEX.test(value)) {
    const hex =
      value.length === 4 ? [...value.slice(1)].map((c) => c + c).join("") : value.slice(1);
    return {
      r: Number.parseInt(hex.slice(0, 2), 16),
      g: Number.parseInt(hex.slice(2, 4), 16),
      b: Number.parseInt(hex.slice(4, 6), 16),
    };
  }
  return null;
}

const two = (n: number): string => n.toString(16).padStart(2, "0");

/** `#rrggbb`, written from the numbers and nothing else. */
export function cssColor(color: Rgb): string {
  return `#${two(color.r)}${two(color.g)}${two(color.b)}`;
}

/**
 * Sets a custom property of ours (`--sb-...`) from a colour, or removes it for null. The only
 * way a card puts a colour from data on the page. The name is ours, never from data.
 */
export function applyColor(element: HTMLElement, name: `--sb-${string}`, color: Rgb | null): void {
  if (color === null) element.style.removeProperty(name);
  else element.style.setProperty(name, cssColor(color));
}
