// What a row has everywhere (design guide, "Rows"): the sign in its soft square at the left, in Now and with what
// a person operates, and the switch at the right, in a list of a room, the controls, the gear menu and the setup.
import { css } from "lit";

export const signStyles = css`
  .sign {
    flex: none;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    margin-right: 10px;
    background: var(--sb-accent-soft);
    color: var(--sb-accent-text);
    border-radius: var(--sb-radius-inner);
  }
  /* What is off is there, and does not ask for a look. */
  .sign[data-tone="idle"] {
    background: var(--sb-surface-control);
    color: var(--sb-text-secondary);
  }
`;

/** After a real input, or in a button that is a switch. On is another place and a full track, not only a colour. */
export const switchStyles = css`
  .flip {
    position: relative;
    flex: none;
    width: calc(var(--sb-space-6) * 2);
    height: calc(var(--sb-space-1) * 7);
    border: var(--sb-line-strong) solid var(--sb-text-secondary);
    border-radius: var(--sb-radius-card);
  }
  .flip::after {
    content: "";
    position: absolute;
    top: 50%;
    left: var(--sb-space-1);
    width: var(--sb-space-4);
    height: var(--sb-space-4);
    margin-top: calc(var(--sb-space-4) / -2);
    background: var(--sb-text-secondary);
    border-radius: var(--sb-radius-round);
  }
  input:checked + .flip,
  input:checked + .face > .flip,
  [aria-checked="true"] > .flip {
    background: var(--sb-accent);
    border-color: var(--sb-accent);
  }
  input:checked + .flip::after,
  input:checked + .face > .flip::after,
  [aria-checked="true"] > .flip::after {
    left: auto;
    right: var(--sb-space-1);
    background: var(--sb-on-accent);
  }
  /* The system takes every colour away but its own, and with it the knob. */
  @media (forced-colors) {
    .flip {
      --sb-text-secondary: ButtonText;
      --sb-accent: Highlight;
      --sb-on-accent: HighlightText;
    }
  }
`;
