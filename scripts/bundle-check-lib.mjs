// What must not be inside the built bundle and its licence file (threats T30 and T43):
// - a URL that is not on the exact allow list (XML namespaces and licence links),
// - private data patterns (see private-patterns-lib.mjs; never the matched text),
// - the words access_token and refresh_token,
// - a long random-looking string: a run of at least LONG_RANDOM_MIN characters from
//   [A-Za-z0-9+/_=-] that holds both a letter and a digit. Ordinary code, class names and
//   words have no such run; a key or a hash has.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { findInText } from "./private-patterns-lib.mjs";

export const LONG_RANDOM_MIN = 40;

// Exact URLs. XML namespaces are identifiers that a browser never fetches.
export const ALLOWED_URLS = new Set([
  "http://www.w3.org/2000/svg",
  "http://www.w3.org/1999/xlink",
  "http://www.w3.org/1999/xhtml",
  "http://www.w3.org/2000/xmlns/",
  "http://www.w3.org/XML/1998/namespace",
  "http://www.w3.org/1998/Math/MathML",
  "https://www.apache.org/licenses/LICENSE-2.0",
  "https://opensource.org/licenses/BSD-3-Clause",
  "https://opensource.org/licenses/MIT",
  // In the licences of the two fonts.
  "https://openfontlicense.org",
  "http://scripts.sil.org/OFL",
  "https://github.com/googlefonts/atkinson-hyperlegible-next",
  "https://github.com/googlefonts/nunito",
]);

const URL_RE = /\b(?:https?|wss?|ftp):\/\/[^\s"'`<>)\]\\}{,;]+/gi;
const TOKEN_WORDS = /(?:access|refresh)_token/gi;
const LONG_RE = new RegExp(`[A-Za-z0-9+/_=-]{${LONG_RANDOM_MIN},}`, "g");

// The outline of an icon is such a run too. Only the exact outlines of our own icon files are left
// out of that check, so any other long string still counts.
const ICON_OUTLINES = [
  "first-paths.ts",
  "paths.ts",
  "edit-paths.ts",
  "home-paths.ts",
  "control-paths.ts",
].flatMap((name) =>
  Array.from(
    readFileSync(new URL(`../frontend/src/icons/${name}`, import.meta.url), "utf8").matchAll(
      /"([Mm][\d ][^"\n]+)"/g,
    ),
    (match) => match[1],
  ),
);

/** The fonts that we looked at, as scripts/make_fonts.py made them. Nothing else ships as a font. */
export const FONT_SUMS = new Map([
  ["legible.woff2", "2bec1e97fa97cf67a847822068f9658ae9907a4a9bb275a728475018159efec9"],
  ["legible-name.woff2", "90129e1187680c799bdda67b82fb3a22cb65d861b85f9c038a19a7b5a4334cf3"],
  ["round.woff2", "bdb85fe1d1fdb7ce09854f9e81233d8caf74361ec12e72f0fc6d504c58cc6d08"],
  ["round-name.woff2", "f96128fa0063c55327ba6daf4f6af7d9f94a1c032931d405900edc6f996f78cb"],
]);

/** The problems of a file of the build: of a font its checksum, of anything else its text. */
export function fileProblems(name, data) {
  if (!name.endsWith(".woff2")) return bundleProblems(name, data.toString("utf8"));
  const sum = createHash("sha256").update(data).digest("hex");
  return [...FONT_SUMS.values()].includes(sum)
    ? []
    : [`${name}: not one of the fonts we looked at`];
}

/**
 * @param {string} name file name for the messages
 * @param {string} text file content
 * @returns {string[]} problems, none of which contains a private-data value
 */
export function bundleProblems(name, text) {
  const problems = [];
  for (const m of text.matchAll(URL_RE)) {
    if (!ALLOWED_URLS.has(m[0]))
      problems.push(`${name}: a URL that is not on the allow list: ${m[0]}`);
  }
  for (const f of findInText(text)) problems.push(`${name}: ${f.rule} (line ${f.line})`);
  if (TOKEN_WORDS.test(text)) problems.push(`${name}: the word access_token or refresh_token`);
  TOKEN_WORDS.lastIndex = 0;
  let rest = text;
  for (const outline of ICON_OUTLINES) rest = rest.split(outline).join(" ");
  for (const m of rest.matchAll(LONG_RE)) {
    if (/[A-Za-z]/.test(m[0]) && /\d/.test(m[0])) {
      problems.push(`${name}: a long random-looking string of ${m[0].length} characters`);
    }
  }
  return problems;
}
