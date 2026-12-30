// Shared stylesheets of the design system (contract 0.6, sections 2 and 4). Ships to the browser.
import { css } from "lit";
import { themeStyles } from "./generated/theme-css.ts";

// Only the panel root includes themeStyles. A card that included it would put the default theme
// on its own :host and override the theme it inherits from the panel.
export { themeStyles };

export const baseStyles = css`
  :host {
    display: block;
    box-sizing: border-box;
    font-family: var(--sb-font-family);
    color: var(--sb-text-primary);
  }
  *,
  *::before,
  *::after {
    box-sizing: inherit;
  }
  /* For a screen reader only. */
  .sr-only {
    position: absolute;
    width: var(--sb-line-hairline);
    height: var(--sb-line-hairline);
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
  }
`;

// One focus style for every control. The ring shows on :focus; only :focus:not(:focus-visible)
// removes it. :focus-visible is never in a selector list, because Chrome 67 would drop the list.
export const focusStyles = css`
  :focus {
    outline: var(--sb-line-ring-width) solid var(--sb-focus);
    outline-offset: var(--sb-line-ring-offset);
  }
  :focus:not(:focus-visible) {
    outline: none;
  }
`;
