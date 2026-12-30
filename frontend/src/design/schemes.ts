// Ready-made schemes: a background with a colour that goes with it. A scheme is not stored; choosing one
// fills in the theme and the accent, and a person can change either after that.
// Placeholders, Wouter decides which ones stay, and their names.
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
