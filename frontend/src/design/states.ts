// The states of a tile (task 0.6.3). Every state differs from every other by more than colour:
// an icon, a word, a border shape, or a ring. The table below is data, so a unit test can prove
// it; the CSS at the bottom draws it with tokens only.
import { css } from "lit";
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

/**
 * Colours and border shapes per state, for an element with the class `tile` that carries
 * `data-state` (the controls inside it are `.main` and `.lamp`). Focus is not here: it is the shared focus style of styles.ts.
 */
export const stateStyles = css`
  /* The accent ring says that the room is in use and nothing else (decision 0025). Lamps and
     attention have their pill. The alarm comes after it, so an alarm always wins. */
  .tile[data-in-use],
  .tile[data-state="alarm"] {
    border-color: var(--ring, var(--sb-accent));
    box-shadow: inset 0 0 0 var(--sb-line-hairline) var(--ring, var(--sb-accent));
  }
  .tile[data-state="alarm"] {
    --ring: var(--sb-alarm);
  }
  /* A pill without a colour is text, in line with the text around it. */
  .tile[data-state="off"] {
    --side: 0;
  }
  .tile[data-state="unavailable"] {
    --side: 0;
    border-style: dashed;
    color: var(--sb-text-secondary);
  }
  /* A calm word of old data is as quiet as "Not known": it does not say how it is now. */
  .tile[data-state="off"][data-old] {
    color: var(--sb-text-secondary);
  }
  .tile[data-state="empty"] {
    border-style: dotted;
    color: var(--sb-text-secondary);
  }
  .main[aria-disabled="true"],
  .lamp[aria-disabled="true"] {
    cursor: default;
  }

  .tile[data-state="on"] .state-pill {
    background: var(--sb-accent-soft);
    color: var(--sb-accent-text);
  }
  /* Full colour: it stands out next to the soft pill of a lamp and the ring of a room in use. */
  .tile[data-state="attention"] .state-pill {
    background: var(--sb-accent);
    color: var(--sb-on-accent);
  }
  .tile[data-state="alarm"] .state-pill {
    background: var(--sb-alarm);
    color: var(--sb-surface-card);
  }

  .bar {
    background: var(--sb-track);
    border-radius: var(--sb-radius-inner);
  }

  @media (prefers-reduced-motion: no-preference) {
    .tile[data-state="loading"] .bar {
      animation: sb-pulse calc(var(--sb-duration-slow) * 3) var(--sb-easing-standard) infinite
        alternate;
    }
    @keyframes sb-pulse {
      from {
        opacity: 0.4;
      }
      to {
        opacity: 1;
      }
    }
  }
`;
