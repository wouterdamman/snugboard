// What must not be inside the built bundle and its licence file (threats T30 and T43):
// - a URL that is not on the exact allow list (XML namespaces and licence links),
// - private data patterns (see private-patterns-lib.mjs; never the matched text),
// - the words access_token and refresh_token,
// - a long random-looking string: a run of at least LONG_RANDOM_MIN characters from
//   [A-Za-z0-9+/_=-] that holds both a letter and a digit. Ordinary code, class names and
//   words have no such run; a key or a hash has.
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
]);

const URL_RE = /\b(?:https?|wss?|ftp):\/\/[^\s"'`<>)\]\\}{,;]+/gi;
const TOKEN_WORDS = /(?:access|refresh)_token/gi;
const LONG_RE = new RegExp(`[A-Za-z0-9+/_=-]{${LONG_RANDOM_MIN},}`, "g");

// The outline of an icon is such a run too. Only the exact outlines of our own icon files are left
// out of that check, so any other long string still counts.
const ICON_OUTLINES = ["first-paths.ts", "paths.ts", "edit-paths.ts"].flatMap((name) =>
  Array.from(
    readFileSync(new URL(`../frontend/src/icons/${name}`, import.meta.url), "utf8").matchAll(
      /"([Mm][\d ][^"\n]+)"/g,
    ),
    (match) => match[1],
  ),
);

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
