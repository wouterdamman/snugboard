// Red says alarm in every theme (contract 2.3b). A colour that a person could take for it is no colour
// for "on". Pure.
import { tintOf } from "./tint.ts";

/**
 * How far from pure red, in degrees of the colour circle, a colour still says red. Making a colour lighter
 * or darker keeps its hue, so this also holds for the colour that is drawn: a test measures that nothing
 * outside it comes close to the alarm colour of any background.
 */
export const NEAR = 21;
/** A greyish, brown or nearly black or white colour says nothing, whatever its hue. Out of 255. */
const VIVID = 75;

export function looksLikeAlarm(hex: string): boolean {
  const { hue, strong, light } = tintOf(hex);
  return strong * (1 - Math.abs(2 * light - 1)) * 255 > VIVID && Math.min(hue, 360 - hue) < NEAR;
}
