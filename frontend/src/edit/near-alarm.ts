// Red says alarm in every theme (contract 2.3b). A colour that a person could take for it is no colour
// for "on". Pure.

/** How far from pure red, in degrees of the colour circle, a colour still says red. */
const NEAR = 16;
/** A greyish or nearly black or white colour says nothing, whatever its hue. */
const VIVID = 60;

export function looksLikeAlarm(hex: string): boolean {
  const [redPart, greenPart, bluePart] = [1, 3, 5].map((at) =>
    Number.parseInt(hex.slice(at, at + 2), 16),
  ) as [number, number, number];
  const [most, least] = [
    Math.max(redPart, greenPart, bluePart),
    Math.min(redPart, greenPart, bluePart),
  ];
  if (most !== redPart || most - least < VIVID) return false;
  return Math.abs(((greenPart - bluePart) / (most - least)) * 60) < NEAR;
}
