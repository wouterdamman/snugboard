import { css, type SVGTemplateResult, svg } from "lit";
import { ICON_PATHS } from "./paths.ts";

/** Every icon the product can draw. Names are ours; paths come from Material Symbols (decision 0007). */
export type IconName = keyof typeof ICON_PATHS;
export const ICON_NAMES = Object.keys(ICON_PATHS) as readonly IconName[];

/** Shown when a name is not in our own list (decision 0007, question A). */
export const FALLBACK_ICON: IconName = "home";

export function isIconName(name: unknown): name is IconName {
  return typeof name === "string" && Object.prototype.hasOwnProperty.call(ICON_PATHS, name);
}

/** The one lookup: a name that is not in our own list gives the fallback, never anything else. */
export function iconPath(name: string): string {
  return ICON_PATHS[isIconName(name) ? name : FALLBACK_ICON];
}

/** An icon for decoration. Meaning is always carried by text next to it. */
export function icon(name: string): SVGTemplateResult {
  return svg`<svg class="sb-icon" viewBox="0 -960 960 960" aria-hidden="true" focusable="false"><path d=${iconPath(name)}></path></svg>`;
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
