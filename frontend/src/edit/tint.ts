// A colour as a person sees it: which one, how strong and how light (HSL). The sliders of the colour picker
// work with it. Pure.

export interface Tint {
  /** Degrees of the colour circle, 0 to 360: red, green, blue and red again. */
  readonly hue: number;
  /** 0 is grey, 1 as strong as it can be. */
  readonly strong: number;
  /** 0 is black, 1 white. */
  readonly light: number;
}

/** Where the names of the words (`ColorNames`) end on the circle. After the last one it is red again. */
const ENDS = [21, 36, 48, 65, 95, 155, 186, 212, 252, 315, 339.01, 360];
const GREY = 11;

/** `hex` is `#rrggbb`. */
export function tintOf(hex: string): Tint {
  const parts = [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255);
  const [redPart, greenPart, bluePart] = parts as [number, number, number];
  const most = Math.max(...parts);
  const span = most - Math.min(...parts);
  const light = most - span / 2;
  if (span === 0) return { hue: 0, strong: 0, light };
  const sixth =
    most === redPart
      ? (greenPart - bluePart) / span
      : most === greenPart
        ? (bluePart - redPart) / span + 2
        : (redPart - greenPart) / span + 4;
  return { hue: (sixth * 60 + 360) % 360, strong: span / (1 - Math.abs(2 * light - 1)), light };
}

/** Always `#rrggbb`. */
export function hexOf({ hue, strong, light }: Tint): string {
  const reach = strong * Math.min(light, 1 - light);
  const part = (from: number) => {
    const k = (from + hue / 30) % 12;
    const value = light - reach * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return `0${Math.round(value * 255).toString(16)}`.slice(-2);
  };
  return `#${part(0)}${part(8)}${part(4)}`;
}

/** What to call a colour: its place in the names, and in the strengths. Grey has no strength. */
export function namesOf({ hue, strong }: Tint): readonly [name: number, strength: number | null] {
  if (strong < 0.08) return [GREY, null];
  return [ENDS.findIndex((end) => hue < end) % GREY, strong < 0.4 ? 0 : strong < 0.7 ? 1 : 2];
}

/** The colour that a person typed or pasted, or null. The text can be anything. */
export function colorIn(text: string): string | null {
  const found = /^\s*#?([0-9a-f]{6})\s*$/i.exec(text);
  return found === null ? null : `#${(found[1] as string).toLowerCase()}`;
}
