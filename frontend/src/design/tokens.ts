// The shape of the design tokens (contract of sub-phase 0.6, docs/contracts/0.6-design-tokens.md).
// This file holds names and types only. The values live in colors.ts (0.6.1), scales.ts (0.6.2)
// and motion.ts (0.6.4); the generator (0.6.6) reads them and writes the CSS variables and the
// tables of docs/design-guide.md.
//
// Names say what a token is for, never what it looks like. A colour word in a name
// (for example "orange" or "dark") is a mistake; a unit test enforces it.

export const THEME_NAMES = ["black", "grey", "white", "pastel"] as const;
export type ThemeName = (typeof THEME_NAMES)[number];
/** Decision 0003: Black is the default theme. */
export const DEFAULT_THEME: ThemeName = "black";

export const COLOR_TOKENS = [
  // Surfaces
  "surface-page", // the page behind everything
  "surface-card", // cards and tiles
  "surface-control", // buttons and other controls that sit on a card or the page
  "surface-selected", // the chosen option of a segmented choice
  "surface-sheet", // bottom sheets and pop-ups
  // Shapes without meaning of their own (never the only carrier of a state)
  "line", // hairline between rows and around a tile
  "track", // empty part of a bar, ring or slider
  "state-off", // the dot of something that is off
  // Text
  "text-primary", // main text
  "text-soft", // strong secondary text, such as a row label
  "text-secondary", // small text that informs
  "text-muted", // section labels (never on a control)
  // Accent: only for what is on or running. A person can choose another one (contract 2.3b)
  "accent", // fills, outlines and dots
  "accent-soft", // translucent tint of the accent behind a marker
  "accent-text", // the accent used as text
  "on-accent", // text and icons on a filled accent
  // What needs a look, and an alarm. The same whatever accent a person chooses. Always shown together with a word, never colour alone
  "attention",
  "alarm",
  "signal-ok",
  "signal-caution",
  "signal-warning",
  "signal-severe",
  // Interaction and layers
  "focus", // the focus ring
  "scrim", // dimmed page behind a sheet
  "halo", // soft ring around a small live dot
] as const;
export type ColorToken = (typeof COLOR_TOKENS)[number];

/** A CSS colour: `#rrggbb` or `rgba(r, g, b, a)` with a in 0..1. */
export type ColorValue = string;
export type ThemeColors = Readonly<Record<ColorToken, ColorValue>>;
export type Colors = Readonly<Record<ThemeName, ThemeColors>>;

export type ContrastKind = "text" | "large-text" | "graphic";
/** Minimum ratio per kind: text 4.5, large text 3.0, graphic objects and controls 3.0. */
export const MIN_CONTRAST: Readonly<Record<ContrastKind, number>> = {
  text: 4.5,
  "large-text": 3.0,
  graphic: 3.0,
};

export interface ContrastRule {
  readonly fg: ColorToken;
  /** The background. When `over` is set, `bg` is translucent and is drawn over `over`. */
  readonly bg: ColorToken;
  readonly over?: ColorToken;
  readonly kind: ContrastKind;
}

const TEXT_SURFACES: readonly ColorToken[] = [
  "surface-page",
  "surface-card",
  "surface-control",
  "surface-sheet",
];
// Labels, alarm and signal colours are never drawn on a control.
const PLAIN_SURFACES: readonly ColorToken[] = ["surface-page", "surface-card", "surface-sheet"];

function rules(
  fgs: readonly ColorToken[],
  bgs: readonly ColorToken[],
  kind: ContrastKind,
): ContrastRule[] {
  // No flatMap: it needs Chrome 69, and this runs when the module loads (decision 0008).
  const out: ContrastRule[] = [];
  for (const fg of fgs) for (const bg of bgs) out.push({ fg, bg, kind });
  return out;
}

export const CONTRAST_RULES: readonly ContrastRule[] = [
  ...rules(["text-primary", "text-soft", "text-secondary", "accent-text"], TEXT_SURFACES, "text"),
  ...rules(["text-muted", "attention", "alarm"], PLAIN_SURFACES, "text"),
  ...rules(
    ["signal-ok", "signal-caution", "signal-warning", "signal-severe"],
    PLAIN_SURFACES,
    "text",
  ),
  ...rules(["text-primary", "text-soft"], ["surface-selected"], "text"),
  // The accent tint sits behind a marker on a card or on the page.
  { fg: "accent-text", bg: "accent-soft", over: "surface-card", kind: "text" },
  { fg: "accent-text", bg: "accent-soft", over: "surface-page", kind: "text" },
  { fg: "accent-text", bg: "accent-soft", over: "surface-sheet", kind: "text" },
  // Body text inside a tile that is on, drawn over the tint.
  { fg: "text-primary", bg: "accent-soft", over: "surface-card", kind: "text" },
  { fg: "on-accent", bg: "accent", kind: "text" },
  // Outlines, dots and fills of the accent, and the focus ring, are graphic objects.
  ...rules(
    ["accent"],
    ["surface-page", "surface-card", "surface-control", "surface-sheet"],
    "graphic",
  ),
  ...rules(["focus"], [...TEXT_SURFACES, "surface-selected"], "graphic"),
];

// Scales: the same in every theme. Numbers are CSS pixels unless the name says otherwise.
export const SPACE_STEPS = ["1", "2", "3", "4", "5", "6", "7"] as const;
export const RADIUS_NAMES = ["card", "control", "inner", "round"] as const;
export const HEIGHT_NAMES = [
  "control", // button and navigation
  "segment", // segment, tab and slider
  "row", // list row
  "row-large", // large row
  "tap-min", // smallest tap target
  "tile-phone",
  "tile-tablet",
  "tile-wide",
] as const;
export const FONT_SIZE_NAMES = [
  "label",
  "meta",
  "body",
  "row-title",
  "number-small",
  "page-title",
  "number-hero",
] as const;
export const FONT_WEIGHT_NAMES = ["light", "regular", "strong"] as const;
export const TRACKING_NAMES = ["number", "label"] as const; // em
export const LINE_NAMES = ["hairline", "strong", "ring-width", "ring-offset"] as const;
export const ICON_SIZE_NAMES = ["small", "medium", "large"] as const;

export type SpaceStep = (typeof SPACE_STEPS)[number];
export type RadiusName = (typeof RADIUS_NAMES)[number];
export type HeightName = (typeof HEIGHT_NAMES)[number];
export type FontSizeName = (typeof FONT_SIZE_NAMES)[number];
export type FontWeightName = (typeof FONT_WEIGHT_NAMES)[number];
export type TrackingName = (typeof TRACKING_NAMES)[number];
export type LineName = (typeof LINE_NAMES)[number];
export type IconSizeName = (typeof ICON_SIZE_NAMES)[number];

export interface Scales {
  readonly space: Readonly<Record<SpaceStep, number>>;
  /** `round` is the string "50%", the others are pixels. */
  readonly radius: Readonly<Record<RadiusName, number | string>>;
  readonly height: Readonly<Record<HeightName, number>>;
  /** The font of the device; a person can choose another (decision 0043). */
  readonly fontFamily: string;
  readonly fontSize: Readonly<Record<FontSizeName, number>>;
  readonly fontWeight: Readonly<Record<FontWeightName, number>>;
  /** In em. */
  readonly tracking: Readonly<Record<TrackingName, number>>;
  readonly line: Readonly<Record<LineName, number>>;
  readonly iconSize: Readonly<Record<IconSizeName, number>>;
  /** Viewport width in pixels: phone below `tablet`, desktop from `desktop`. */
  readonly breakpoint: Readonly<Record<"tablet" | "desktop", number>>;
}

export const DURATION_NAMES = ["fast", "normal", "slow"] as const;
export const EASING_NAMES = ["standard"] as const;
export type DurationName = (typeof DURATION_NAMES)[number];
export type EasingName = (typeof EASING_NAMES)[number];

export interface MotionTokens {
  /** Milliseconds. */
  readonly duration: Readonly<Record<DurationName, number>>;
  readonly easing: Readonly<Record<EasingName, string>>;
}

export interface DesignTokens {
  readonly colors: Colors;
  readonly scales: Scales;
  readonly motion: MotionTokens;
}

/** Prefix of every CSS variable the design system writes. */
export const CSS_PREFIX = "sb";
/** `cssVar("surface-card")` is `var(--sb-surface-card)`. */
export const cssVar = (name: string): string => `var(--${CSS_PREFIX}-${name})`;
