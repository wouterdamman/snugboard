// Proofs that read the source text of the product (contract 1.3, sections 2 and 5): only the
// dialog makes a confirmation, and a service is called from two places only.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { repoFiles } from "../../../../scripts/test-layout.mjs";

const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));

/** The text of a file without comments, so that a word in a comment is not a use. */
function code(path: string): string {
  return readFileSync(`${ROOT}${path}`, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");
}

/** Files of the product: the panel, the cards and the demo, not the tests. */
const product = repoFiles(ROOT).filter((f) => /^frontend\/(src|demo)\/.*\.ts$/.test(f));

/** Files, out of `files`, whose code matches `pattern`. */
export function filesWith(files: readonly string[], pattern: RegExp, read = code): string[] {
  return files.filter((f) => pattern.test(read(f))).sort();
}

test("the product has files to look at", () => {
  assert.ok(product.length > 30);
  assert.ok(product.includes("frontend/src/cards/base/deliberate-dialog.ts"));
});

test("createDeliberateIntent is made in one file, and defined in one", () => {
  assert.deepEqual(filesWith(product, /\bcreateDeliberateIntent\b/), [
    "frontend/src/cards/base/deliberate-dialog.ts",
    "frontend/src/home/deliberate-intent.ts",
  ]);
});

test("the finder sees a planted caller, so the proof above means something", () => {
  const planted = new Map([
    ["frontend/src/cards/a.ts", 'import { createDeliberateIntent } from "../home/deliberate.ts";'],
    ["frontend/src/cards/b.ts", "// createDeliberateIntent is only mentioned here\nexport {};"],
    ["frontend/src/cards/c.ts", "const intent = createDeliberateIntent(x, 1);"],
    ["frontend/src/cards/d.ts", "const f = createDeliberateIntent ;"],
  ]);
  const read = (path: string) => (planted.get(path) ?? "").replace(/(^|[^:])\/\/.*$/gm, "$1");
  assert.deepEqual(filesWith([...planted.keys()], /\bcreateDeliberateIntent\b/, read), [
    "frontend/src/cards/a.ts",
    "frontend/src/cards/c.ts",
    "frontend/src/cards/d.ts",
  ]);
});

test("a service is called from the shared action, the lamps of Home and the real source, nowhere else", () => {
  const callers = filesWith(
    product.filter((f) => f.startsWith("frontend/src/")),
    /\bsource\s*\??\.\s*call\s*\(|\.callService\s*\(|\.callWS\s*\(/,
  );
  assert.deepEqual(callers, [
    "frontend/src/cards/base/action.ts",
    "frontend/src/cards/room-tile.ts",
    "frontend/src/home/ha/source.ts",
    // All lamps off: only lights, and none that asks first (lampsOf in modules/controls.ts).
    "frontend/src/modules/arrange.ts",
  ]);
});

test("the dialog confirms through the one shared action and nothing else", () => {
  const dialog = code("frontend/src/cards/base/deliberate-dialog.ts");
  assert.match(dialog, /\brunAction\(/);
  assert.doesNotMatch(dialog, /\.call\s*\(/);
  assert.doesNotMatch(dialog, /<input|<textarea|<select|contenteditable/i, "no code field in 1.3");
  assert.match(dialog, /<slot name="code">/, "room for the code field of 1.5");
});

test("the base never sets a style or a link from a value of its own making", () => {
  for (const file of product.filter((f) => f.startsWith("frontend/src/cards/base/"))) {
    const text = code(file);
    assert.doesNotMatch(
      text,
      /\.innerHTML|\.outerHTML|insertAdjacentHTML|\.cssText|\.href\s*=|\.src\s*=|unsafeCSS|unsafeHTML|unsafeSVG|\bsetAttribute\(/,
      file,
    );
  }
});
