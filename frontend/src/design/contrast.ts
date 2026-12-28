import {
  CONTRAST_RULES,
  type Colors,
  type ColorToken,
  type ContrastKind,
  type ContrastRule,
  MIN_CONTRAST,
  THEME_NAMES,
  type ThemeName,
} from "./tokens.ts";

/**
 * Safety margin on top of the WCAG minimum. Scanners such as axe round the channels of a blended
 * background, and one pair at exactly 4.51 read 4.49 there. A pair must pass with this much to spare.
 */
export const CONTRAST_MARGIN = 0.05;

/** A colour with channels 0..255 and alpha 0..1. */
export interface Rgba {
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly a: number;
}

export interface ContrastResult {
  readonly theme: ThemeName;
  readonly fg: ColorToken;
  readonly bg: ColorToken;
  readonly over: ColorToken | undefined;
  readonly kind: ContrastKind;
  readonly ratio: number;
  readonly min: number;
  readonly pass: boolean;
}

const HEX3 = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i;
const HEX6 = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i;
const RGB = /^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/i;
const RGBA = /^rgba\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d*\.?\d+)\s*\)$/i;

function group(match: RegExpExecArray, index: number): string {
  const text = match[index];
  if (text === undefined) throw new Error(`colour: missing part ${index} in ${match[0]}`);
  return text;
}

function channel(text: string): number {
  const value = Number(text);
  if (!Number.isInteger(value) || value > 255)
    throw new Error(`colour: channel ${text} out of range`);
  return value;
}

/** Parses `#rgb`, `#rrggbb`, `rgb(r, g, b)` and `rgba(r, g, b, a)`. Throws on anything else. */
export function parseColor(value: string): Rgba {
  const text = value.trim();
  const hex3 = HEX3.exec(text);
  if (hex3) {
    return {
      r: Number.parseInt(group(hex3, 1) + group(hex3, 1), 16),
      g: Number.parseInt(group(hex3, 2) + group(hex3, 2), 16),
      b: Number.parseInt(group(hex3, 3) + group(hex3, 3), 16),
      a: 1,
    };
  }
  const hex6 = HEX6.exec(text);
  if (hex6) {
    return {
      r: Number.parseInt(group(hex6, 1), 16),
      g: Number.parseInt(group(hex6, 2), 16),
      b: Number.parseInt(group(hex6, 3), 16),
      a: 1,
    };
  }
  const rgb = RGB.exec(text);
  if (rgb) {
    return {
      r: channel(group(rgb, 1)),
      g: channel(group(rgb, 2)),
      b: channel(group(rgb, 3)),
      a: 1,
    };
  }
  const rgba = RGBA.exec(text);
  if (rgba) {
    const a = Number(group(rgba, 4));
    if (a < 0 || a > 1) throw new Error(`colour: alpha ${group(rgba, 4)} out of range`);
    return {
      r: channel(group(rgba, 1)),
      g: channel(group(rgba, 2)),
      b: channel(group(rgba, 3)),
      a,
    };
  }
  throw new Error(`colour: not understood: ${value}`);
}

function linear(value: number): number {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** WCAG 2.x relative luminance of the colour (alpha is ignored). */
export function relativeLuminance(color: Rgba): number {
  return 0.2126 * linear(color.r) + 0.7152 * linear(color.g) + 0.0722 * linear(color.b);
}

/** WCAG 2.x contrast ratio, from 1 to 21. The order of the arguments does not matter. */
export function contrastRatio(fg: Rgba, bg: Rgba): number {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/** Alpha-blends `top` over `bottom`. The channels are not rounded. */
export function composite(top: Rgba, bottom: Rgba): Rgba {
  const a = top.a + bottom.a * (1 - top.a);
  const blend = (t: number, b: number): number => (t * top.a + b * bottom.a * (1 - top.a)) / a;
  return {
    r: blend(top.r, bottom.r),
    g: blend(top.g, bottom.g),
    b: blend(top.b, bottom.b),
    a,
  };
}

/**
 * Checks every rule in every theme. A rule with `over` draws its translucent `bg` over `over`
 * first; that result is the background. Ratios are compared unrounded against MIN_CONTRAST.
 */
export function checkContrast(
  colors: Colors,
  rules: readonly ContrastRule[] = CONTRAST_RULES,
): ContrastResult[] {
  const results: ContrastResult[] = [];
  for (const theme of THEME_NAMES) {
    const palette = colors[theme];
    for (const rule of rules) {
      const bottom = rule.over === undefined ? undefined : parseColor(palette[rule.over]);
      const bgColor = parseColor(palette[rule.bg]);
      const bgOpaque = bottom === undefined ? bgColor : composite(bgColor, bottom);
      const fgColor = parseColor(palette[rule.fg]);
      const fgOpaque = fgColor.a < 1 ? composite(fgColor, bgOpaque) : fgColor;
      const ratio = contrastRatio(fgOpaque, bgOpaque);
      const min = MIN_CONTRAST[rule.kind] + CONTRAST_MARGIN;
      results.push({
        theme,
        fg: rule.fg,
        bg: rule.bg,
        over: rule.over,
        kind: rule.kind,
        ratio,
        min,
        pass: ratio >= min,
      });
    }
  }
  return results;
}

/** The results that did not pass. */
export function failures(results: readonly ContrastResult[]): ContrastResult[] {
  return results.filter((result) => !result.pass);
}
