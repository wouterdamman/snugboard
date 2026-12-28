import assert from "node:assert/strict";
import { test } from "node:test";
import {
  COLOR_TOKENS,
  CONTRAST_RULES,
  cssVar,
  DEFAULT_THEME,
  DURATION_NAMES,
  EASING_NAMES,
  FONT_SIZE_NAMES,
  HEIGHT_NAMES,
  ICON_SIZE_NAMES,
  LINE_NAMES,
  MIN_CONTRAST,
  RADIUS_NAMES,
  SPACE_STEPS,
  THEME_NAMES,
  TRACKING_NAMES,
} from "../../../src/design/tokens.ts";

const LOOK_WORDS = [
  "black",
  "white",
  "grey",
  "gray",
  "red",
  "green",
  "blue",
  "orange",
  "yellow",
  "pink",
  "purple",
  "dark",
  "light",
];

test("four themes, Black is the default (decision 0003)", () => {
  assert.deepEqual([...THEME_NAMES], ["black", "grey", "white", "pastel"]);
  assert.equal(DEFAULT_THEME, "black");
});

test("token names are unique and say what they are for, not what they look like", () => {
  const groups: readonly (readonly string[])[] = [
    COLOR_TOKENS,
    SPACE_STEPS,
    RADIUS_NAMES,
    HEIGHT_NAMES,
    FONT_SIZE_NAMES,
    TRACKING_NAMES,
    LINE_NAMES,
    ICON_SIZE_NAMES,
    DURATION_NAMES,
    EASING_NAMES,
  ];
  for (const names of groups) {
    assert.equal(new Set(names).size, names.length, `duplicate in ${names.join(",")}`);
    for (const name of names) {
      assert.match(name, /^[a-z0-9]+(-[a-z0-9]+)*$/, `${name} is not kebab-case`);
      for (const word of name.split("-")) {
        assert.ok(!LOOK_WORDS.includes(word), `${name} names a look (${word})`);
      }
    }
  }
});

test("contrast rules name real tokens, once each, and every kind has a minimum", () => {
  assert.equal(MIN_CONTRAST.text, 4.5);
  assert.equal(MIN_CONTRAST["large-text"], 3.0);
  assert.equal(MIN_CONTRAST.graphic, 3.0);
  const known = new Set<string>(COLOR_TOKENS);
  for (const rule of CONTRAST_RULES) {
    assert.ok(known.has(rule.fg) && known.has(rule.bg), `unknown token in ${JSON.stringify(rule)}`);
    if (rule.over) assert.ok(known.has(rule.over));
  }
  const keys = CONTRAST_RULES.map((r) => `${r.fg}|${r.bg}|${r.over ?? ""}`);
  assert.equal(new Set(keys).size, keys.length);
});

test("css variables share one prefix", () => {
  assert.equal(cssVar("surface-card"), "var(--sb-surface-card)");
});
