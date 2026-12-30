// Ready-made schemes: a background with a colour that goes with it. A scheme is not stored; choosing one
// fills in the theme and the accent, and a person can change either after that.
// Wouter chose these five and their names (docs/decisions/0038-our-own-colour-picker.md).
import type { ThemeName } from "../design/tokens.ts";

export type SchemeId = "ember" | "harbour" | "paper" | "meadow" | "blossom";

export interface Scheme {
  readonly id: SchemeId;
  readonly theme: ThemeName;
  /** `theme` is the accent that the theme has itself. */
  readonly accent: string;
}

export const SCHEMES: readonly Scheme[] = [
  { id: "ember", theme: "black", accent: "theme" },
  { id: "harbour", theme: "grey", accent: "#4fb3e8" },
  { id: "paper", theme: "white", accent: "#2563c9" },
  { id: "meadow", theme: "pastel", accent: "#3f7d4e" },
  { id: "blossom", theme: "pastel", accent: "theme" },
];

/**
 * The colours in the small picture of a scheme. A test compares them with colors.ts, which is too large to
 * fetch for five pictures.
 */
export const PICTURE_PARTS = [
  "accent",
  "accent-text",
  "surface-page",
  "surface-card",
  "line",
  "text-primary",
] as const;
export const PICTURES: Readonly<Record<ThemeName, readonly [accent: string, ...string[]]>> = {
  black: ["#ff8a1f", "#ff8a1f", "#000000", "#0f0f0f", "#1c1c1c", "#f5f5f5"],
  grey: ["#ff8a1f", "#ffa756", "#2c2c2e", "#3a3a3d", "#48484c", "#f5f5f5"],
  white: ["#bc5908", "#a14c06", "#f2f2f7", "#ffffff", "#e5e5ea", "#111111"],
  pastel: ["#b84f86", "#97416e", "#f6efe7", "#fffaf4", "#eee4da", "#2f2a36"],
};

/** The ready colours of the colour picker, in the order of the slider. A test keeps them apart from red and each other. */
export const READY: readonly string[] = [
  "#ff8a1f",
  "#f0b01e",
  "#e3d03a",
  "#a3c93a",
  "#3f7d4e",
  "#2fb5a5",
  "#4fb3e8",
  "#2563c9",
  "#8e5bd0",
  "#b84f86",
];
