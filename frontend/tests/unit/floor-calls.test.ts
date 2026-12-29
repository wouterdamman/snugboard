// check:floor looks at CSS and at syntax, not at every method that a script calls. This looks for
// calls that are newer than our floor (Chrome 67, Safari 15.4, decision 0008) in the product code.
// `toggleAttribute` is Chrome 69 and was in a first version of the wide card (decision 0017).
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const NODE_ONLY = new Set(
  (
    JSON.parse(
      readFileSync(
        fileURLToPath(new URL("../../../scripts/floor-node-only.json", import.meta.url)),
        "utf8",
      ),
    ) as { file: string }[]
  ).map((entry) => entry.file),
);
const SRC = fileURLToPath(new URL("../../src", import.meta.url));

/** Method or property, and the first Chrome that has it. */
const TOO_NEW: readonly [RegExp, string][] = [
  [/\.toggleAttribute\(/, "Element.toggleAttribute (Chrome 69)"],
  [/\.flatMap?\(/, "Array flat and flatMap (Chrome 69)"],
  [/Object\.fromEntries\(/, "Object.fromEntries (Chrome 73)"],
  [/\.matchAll\(/, "String.matchAll (Chrome 73)"],
  [/Promise\.allSettled\(/, "Promise.allSettled (Chrome 76)"],
  [/\.replaceAll\(/, "String.replaceAll (Chrome 85)"],
  [/\.replaceChildren\(/, "replaceChildren (Chrome 86)"],
  [/\.at\(-?\d/, "Array and String .at (Chrome 92)"],
  [/Object\.hasOwn\(/, "Object.hasOwn (Chrome 93)"],
  [/\.findLast(Index)?\(/, "findLast (Chrome 97)"],
  [/structuredClone\(/, "structuredClone (Chrome 98)"],
  [/AbortSignal\.timeout\(/, "AbortSignal.timeout (Chrome 103)"],
];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : path.endsWith(".ts") ? [path] : [];
  });
}

test("the product code calls nothing that is newer than the browser floor", () => {
  const found: string[] = [];
  for (const file of files(SRC)) {
    if (NODE_ONLY.has(`frontend/src/${file.slice(SRC.length + 1)}`)) continue;
    const text = readFileSync(file, "utf8");
    text.split("\n").forEach((line, index) => {
      if (line.trimStart().startsWith("//") || line.trimStart().startsWith("*")) return;
      for (const [pattern, what] of TOO_NEW) {
        if (pattern.test(line)) found.push(`${file.slice(SRC.length + 1)}:${index + 1} ${what}`);
      }
    });
  }
  assert.deepEqual(found, []);
});
