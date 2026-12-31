// The two fonts that a person can choose (decision 0043). They come with the integration: nothing is
// asked from outside. This file and a font are only downloaded by who chose one, or who opens the page
// where fonts are chosen (then a tiny file per font, with just the letters of its name).
import legible from "../../fonts/legible.woff2";
import legibleName from "../../fonts/legible-name.woff2";
import round from "../../fonts/round.woff2";
import roundName from "../../fonts/round-name.woff2";
import type { FontName } from "./look.ts";

/** `MOVED_MS` of keep-place.ts. An import would make a file of its own of it in the first load. */
export const HOLD_MS = 800;
const FAMILY = "--sb-font-family";
/** The font of the device while another one is worn, for the button that brings it back. */
const STANDARD = "--sb-font-standard";
const FILES: Readonly<Record<FontName, string>> = { legible, round };
const NAMES: Readonly<Record<FontName, string>> = { legible: legibleName, round: roundName };
/**
 * A font that every device has, stretched to the size of ours: until the file is here the text already
 * takes the same room, so nearly nothing moves. Ascent, descent and width, measured on the files.
 */
const NEAR: Readonly<Record<FontName, readonly [string, string, string]>> = {
  legible: ["98.4%", "31.6%", "100%"],
  round: ["101.1%", "35.3%", "101.5%"],
};

/** The address is made of the name that the build gave the file, next to this one. Never of data. */
const at = (file: string) => `url("${new URL(file, import.meta.url).href}") format("woff2")`;
const family = (name: FontName) => `Snugboard ${name}`;
const WEIGHTS = "300 600";

const faces = new Map<string, FontFace>();
function face(id: string, source: string, more: object): FontFace {
  let found = faces.get(id);
  if (found === undefined) {
    found = new FontFace(id, source, more);
    faces.set(id, found);
    document.fonts.add(found);
  }
  return found;
}

/** The names on the buttons, each in its own font. */
export function showNames(): void {
  for (const name of Object.keys(NAMES) as FontName[])
    face(`${family(name)} name`, at(NAMES[name]), { weight: WEIGHTS, display: "swap" });
}

/** Draws an element in a font, or in the one of the device again. */
export function wear(element: HTMLElement, name: FontName | undefined): void {
  const { style } = element;
  style.removeProperty(FAMILY);
  style.removeProperty(STANDARD);
  if (name === undefined) return;
  const standard = getComputedStyle(element).getPropertyValue(FAMILY);
  // floor-ok: only names here
  const [ascentOverride, descentOverride, sizeAdjust] = NEAR[name];
  const near = `${family(name)} near`;
  face(near, 'local("Arial"), local("Liberation Sans"), local("Helvetica Neue"), local("Roboto")', {
    ascentOverride, // floor-ok: an old browser ignores it, and then it is just that font
    descentOverride, // floor-ok: the same
    lineGapOverride: "0%",
    sizeAdjust, // floor-ok: the same
  });
  const own = face(family(name), at(FILES[name]), { weight: WEIGHTS, display: "swap" });
  const here = own.status === "loaded";
  style.setProperty(STANDARD, standard);
  style.setProperty(FAMILY, `"${family(name)}", "${near}", ${standard}`);
  // Without the file the font of the device stays, and nobody has to do anything.
  if (!here)
    own.load().then(
      () => hold(element),
      () => undefined,
    );
}

/** Things may have moved a little under a finger: no press for a moment (decision 0024). */
function hold({ style }: HTMLElement): void {
  const press = (events: string) => {
    style.pointerEvents = events;
    style.setProperty("--press", events);
  };
  press("none");
  setTimeout(() => press(""), HOLD_MS);
}
