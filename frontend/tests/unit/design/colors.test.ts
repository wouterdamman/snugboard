import assert from "node:assert/strict";
import { test } from "node:test";
import { colors } from "../../../src/design/colors.ts";
import { checkContrast, failures, parseColor } from "../../../src/design/contrast.ts";
import {
  COLOR_TOKENS,
  CONTRAST_RULES,
  type Colors,
  type ColorToken,
  THEME_NAMES,
  type ThemeName,
} from "../../../src/design/tokens.ts";

const sorted = (names: readonly string[]): string[] => [...names].sort();

test("every theme has every colour token and nothing else", () => {
  assert.deepEqual(sorted(Object.keys(colors)), sorted(THEME_NAMES));
  for (const theme of THEME_NAMES) {
    assert.deepEqual(sorted(Object.keys(colors[theme])), sorted(COLOR_TOKENS), theme);
  }
});

test("every colour value parses", () => {
  for (const theme of THEME_NAMES) {
    for (const token of COLOR_TOKENS) {
      assert.doesNotThrow(() => parseColor(colors[theme][token]), `${theme} ${token}`);
    }
  }
});

test("every rule of CONTRAST_RULES passes in every theme", () => {
  const results = checkContrast(colors);
  const failing = failures(results).map(
    (row) =>
      `${row.theme} ${row.fg} on ${row.bg}${row.over ? ` over ${row.over}` : ""} ` +
      `(${row.kind}): ${row.ratio.toFixed(2)} < ${row.min}`,
  );
  assert.deepEqual(failing, [], `failing rows:\n${failing.join("\n")}`);
});

test("the check returns one row per rule and theme", () => {
  assert.equal(checkContrast(colors).length, CONTRAST_RULES.length * THEME_NAMES.length);
});

test("PLANTED FAILURE: muted text at #222222 on black turns the check red", () => {
  const mutable: Record<ThemeName, Record<ColorToken, string>> = structuredClone(colors);
  mutable.black["text-muted"] = "#222222";
  const planted: Colors = mutable;
  const failing = failures(checkContrast(planted));
  assert.ok(failing.length > 0, "the planted value must fail the check");
  assert.ok(
    failing.some((row) => row.theme === "black" && row.fg === "text-muted"),
    `expected black text-muted in the failures, got ${JSON.stringify(failing)}`,
  );
});
