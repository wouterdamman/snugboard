import type { SVGTemplateResult } from "lit";
import { drawPath } from "./first.ts";
import { ICON_PATHS } from "./paths.ts";

export { iconStyles } from "./first.ts";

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
  return drawPath(iconPath(name));
}
