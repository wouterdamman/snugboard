import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

// The browser floor of decision 0008 for the CSS of the layouts: `env()` needs a fallback line
// right before it for the same property, and flex `gap`, `inset`, `aspect-ratio`, container queries
// and `:has()` are not used. (`pnpm check:floor` checks the rest against the compatibility data.)
const dir = new URL("../../../src/layout/", import.meta.url);
const files = readdirSync(dir).filter((name) => name.endsWith(".ts"));

test("the layout folder has source files", () => {
  assert.ok(files.length >= 5);
});

for (const name of files) {
  const lines = readFileSync(new URL(name, dir), "utf8").split("\n");

  test(`${name}: every env() has a fallback line before it`, () => {
    lines.forEach((line, index) => {
      const match = /^\s*([a-z-]+)\s*:\s*[^;]*\benv\(/.exec(line);
      if (!match) return;
      const before = lines[index - 1] ?? "";
      assert.ok(
        new RegExp(`^\\s*${match[1]}\\s*:\\s*[^;]*;`).test(before) && !before.includes("env("),
        `${name}:${index + 1}: env() without a fallback line for ${match[1]}`,
      );
    });
  });

  test(`${name}: no property or rule above the floor`, () => {
    const css = lines.join("\n");
    assert.doesNotMatch(css, /(^|[\s;{])(?:inset|aspect-ratio|container-type|container-name)\s*:/);
    assert.doesNotMatch(css, /@container/);
    assert.doesNotMatch(css, /:has\(/);
    assert.doesNotMatch(css, /(^|[\s;{])(?:column-gap|row-gap|gap)\s*:/);
  });
}
