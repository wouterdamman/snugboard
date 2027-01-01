// How the dashboard looks, from the settings (contract 2.3b): the theme, one accent colour of a
// person's own, the size of text, and what makes it easier to read. Part of the first load, so that
// the first draw has the right colours. Everything that comes in is hostile: what is not one of the
// known words, a colour or a number is as if it was not there.

export interface Look {
  /** Null: light or dark, as the device asks. */
  readonly theme: string | null;
  /** `#rrggbb`. Null: the accent of the theme. */
  readonly accent: string | null;
  /** 1 is the normal size. */
  readonly textScale: number;
  /** Null: the language that the person chose in Home Assistant. */
  readonly language: string | null;
  /** The keys of the settings that are on out of `WISHES`, for the styles (generated/theme-css.ts), and the font. */
  readonly wishes: string;
}

/**
 * What the accent is drawn on, per theme: the page, a card and a control. The control is the hardest one
 * to read on. A test compares them with colors.ts, which is too large for the first load.
 */
export const GROUNDS: ReadonlyMap<unknown, readonly [string, string, string]> = new Map([
  ["black", ["#000000", "#0f0f0f", "#1a1a1a"]],
  ["grey", ["#2c2c2e", "#3a3a3d", "#4a4a4e"]],
  ["white", ["#f2f2f7", "#ffffff", "#e9e9ee"]],
  ["pastel", ["#f6efe7", "#fffaf4", "#f0e6da"]],
]);

/** What makes the dashboard easier to read: stronger contrast, words next to signs, less movement. */
const WISHES = ["high_contrast", "extra_labels", "reduce_motion"];

/** The fonts that a person can choose besides the one of the device (decision 0043). */
export const FONTS = ["legible", "round"] as const;
export type FontName = (typeof FONTS)[number];

/** The keys of the settings that the look is made of. */
export const LOOK_KEYS = ["theme", "accent", "text_scale", "language", "font", ...WISHES];

/** `get` gives the value of a key of the settings, merged. */
export function lookOf(get: (key: string) => unknown): Look {
  const [theme, accent, scale] = [get("theme"), get("accent"), get("text_scale")];
  return {
    theme: GROUNDS.has(theme) ? (theme as string) : null,
    accent: /^#[0-9a-f]{6}$/i.test(accent as string) ? `${accent}` : null,
    textScale: typeof scale === "number" ? Math.min(Math.max(scale, 80), 200) / 100 : 1,
    language: ["en", "nl"].find((name) => name === get("language")) ?? null,
    wishes: [
      ...WISHES.filter((key) => get(key) === true),
      ...FONTS.filter((name) => name === get("font")),
    ].join(" "),
  };
}

type Rgb = readonly number[];
const rgb = (hex: string): Rgb => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
const mix = (from: Rgb, to: Rgb, share: number): Rgb =>
  from.map((value, index) => Math.round(value + ((to[index] as number) - value) * share));
/** The relative luminance of WCAG 2, plus the 0.05 that every ratio needs. */
const light = (color: Rgb): number =>
  color.reduce((sum, value, index) => {
    const c = value / 255;
    const part = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    // In ten-thousandths: as fractions the scan for private data takes them for a place on the map.
    return sum + (part * ([2126, 7152, 722][index] as number)) / 10000;
  }, 0.05);
const ratio = (a: Rgb, b: Rgb): number => {
  const [x, y] = [light(a), light(b)];
  return x > y ? x / y : y / x;
};
const BLACK = [0, 0, 0];
const WHITE = [255, 255, 255];
/** How much of the accent is in the soft tint. */
const SOFT = 0.14;

/**
 * The accent colours of a theme for a colour that a person chose, in the order of `ACCENTS`. The colour
 * becomes lighter on a dark theme, or darker on a light one, just as far as needed: 3 to 1 for shapes,
 * 4.5 to 1 for text.
 */
export function accentColors(theme: string, chosen: string): readonly string[] {
  const [page, card, control] = (GROUNDS.get(theme) as readonly string[]).map(rgb) as [
    Rgb,
    Rgb,
    Rgb,
  ];
  const far = light(control) < 0.3 ? WHITE : BLACK;
  const until = (from: Rgb, least: number, grounds: readonly Rgb[]): Rgb => {
    let color = from;
    for (let share = 0; share < 1; share += 0.02) {
      color = mix(from, far, share);
      if (grounds.every((ground) => ratio(color, ground) >= least)) break;
    }
    return color;
  };
  const fill = until(rgb(chosen), 3.05, [page, card, control]);
  const tints = [page, card].map((ground) => mix(ground, fill, SOFT));
  return [
    `rgb(${fill.join()})`,
    `rgba(${fill.join()},${SOFT})`,
    `rgb(${until(fill, 4.6, [page, card, control, ...tints]).join()})`,
    ratio(fill, BLACK) > ratio(fill, WHITE) ? "#000000" : "#ffffff",
  ];
}

export const ACCENTS = ["accent", "accent-soft", "accent-text", "on-accent"];

/** The look of a home without settings. */
export const PLAIN = lookOf(() => undefined);

/** A font was chosen since this page was opened: only then its file is fetched. */
let worn = false;

/** Draws an element, and everything in it, in this look. `device` is the theme when none is chosen. */
export function dress(element: HTMLElement, look: Look, device: string): void {
  const { style } = element;
  const theme = look.theme ?? device;
  const colors = look.accent === null ? [] : accentColors(theme, look.accent);
  element.setAttribute("data-theme", theme);
  element.setAttribute("data-wishes", look.wishes);
  // `null` takes the colour away again.
  ACCENTS.forEach((name, index) => {
    style.setProperty(`--sb-${name}`, colors[index] ?? null);
  });
  style.setProperty("--sb-scale", `${look.textScale}`);
  // Small text stays 11 px or larger, also where somebody made all text smaller.
  style.setProperty("--sb-small", look.textScale < 0.92 ? "0.92" : null);
  const font = FONTS.find((name) => look.wishes.includes(name));
  if (font || worn) {
    worn = true;
    void import("./fonts.ts").then(
      ({ wear }) => wear(element, font),
      () => undefined,
    );
  }
}
