// A switch after a real input. A file of its own: a list of things has it too, and not the rest of picks.ts.
import { css } from "lit";

export const switchStyles = css`
  .switch {
    position: relative;
    flex: none;
    width: calc(var(--sb-space-6) * 2);
    height: calc(var(--sb-space-1) * 7);
    border: var(--sb-line-strong) solid var(--sb-text-secondary);
    border-radius: var(--sb-radius-card);
  }
  .switch::after {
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
  input:checked + .switch,
  input:checked + .face > .switch {
    background: var(--sb-accent);
    border-color: var(--sb-accent);
  }
  input:checked + .switch::after,
  input:checked + .face > .switch::after {
    left: auto;
    right: var(--sb-space-1);
    background: var(--sb-on-accent);
  }
  /* The system takes every colour away but its own, and with it the knob. */
  @media (forced-colors) {
    .switch {
      --sb-text-secondary: ButtonText;
      --sb-accent: Highlight;
      --sb-on-accent: HighlightText;
    }
  }
`;
