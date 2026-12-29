// The icons of the first screen. Code that is in the first load imports this file; `icons.ts` has
// every icon and comes with the cards (a build check guards that).
import { css, type SVGTemplateResult, svg } from "lit";
import { FIRST_ICON_PATHS } from "./first-paths.ts";

export type FirstIconName = keyof typeof FIRST_ICON_PATHS;

/** Draws a path of our own lists. Only this folder calls it: never with data. */
export function drawPath(path: string): SVGTemplateResult {
  return svg`<svg class="sb-icon" viewBox="0 -960 960 960" aria-hidden="true" focusable="false"><path d=${path}></path></svg>`;
}

/** An icon of the first screen, for decoration. Meaning is always carried by text next to it. */
export function firstIcon(name: FirstIconName): SVGTemplateResult {
  return drawPath(FIRST_ICON_PATHS[name]);
}

/** Size follows the icon scale. A component sets `--sb-icon-size` or accepts the medium default. */
export const iconStyles = css`
  .sb-icon {
    width: var(--sb-icon-size, var(--sb-icon-size-medium));
    height: var(--sb-icon-size, var(--sb-icon-size-medium));
    fill: currentColor;
    flex: none;
  }
`;
