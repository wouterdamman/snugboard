// The states of a tile as data (task 0.6.3), for the guide and for the test that proves it: every
// state differs from every other by more than colour. Nobody downloads this; the tile draws them with
// the icons and the styles of states.ts, and a test compares the icons.
import type { FirstIconName } from "../icons/first.ts";

export const STATE_NAMES = [
  "on",
  "off",
  "attention",
  "alarm",
  "unavailable",
  "loading",
  "empty",
  "focus",
] as const;
export type StateName = (typeof STATE_NAMES)[number];

export type BorderShape = "solid" | "dashed" | "dotted";

export interface StateCue {
  /** The icon that sits next to the word. Null when the state has none. */
  readonly icon: FirstIconName | null;
  /** Key of the word in the tile strings. Null when the state shows no word of its own. */
  readonly word: string | null;
  /** Shape of the border. Colour is not part of it. */
  readonly border: BorderShape;
  /** An extra inner ring (alarm) or an outer outline (focus). */
  readonly ring: "none" | "inner" | "outline";
  /** Placeholder bars instead of content. */
  readonly skeleton: boolean;
}

export const STATE_CUES: Readonly<Record<StateName, StateCue>> = {
  on: { icon: "light-on", word: "on", border: "solid", ring: "none", skeleton: false },
  off: { icon: "light", word: "off", border: "solid", ring: "none", skeleton: false },
  attention: {
    icon: "attention",
    word: "attention",
    border: "solid",
    ring: "none",
    skeleton: false,
  },
  alarm: { icon: "alarm", word: "alarm", border: "solid", ring: "inner", skeleton: false },
  unavailable: {
    icon: "unavailable",
    word: "unavailable",
    border: "dashed",
    ring: "none",
    skeleton: false,
  },
  loading: { icon: "loading", word: "loading", border: "solid", ring: "none", skeleton: true },
  empty: { icon: "home", word: "empty", border: "dotted", ring: "none", skeleton: false },
  focus: { icon: null, word: null, border: "solid", ring: "outline", skeleton: false },
};

/** What makes two states look different without colour. Two states never share one. */
export function cueSignature(state: StateName): string {
  const cue = STATE_CUES[state];
  return [cue.icon ?? "-", cue.word ?? "-", cue.border, cue.ring, cue.skeleton ? "bars" : "-"].join(
    "|",
  );
}
