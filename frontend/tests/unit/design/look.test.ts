// The look from the settings (docs/contracts/2.3b-gear-menu.md): hostile values, and an accent colour of
// a person's own that stays readable everywhere.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { mergeSettings } from "../../../src/data/settings.ts";
import { colors } from "../../../src/design/colors.ts";
import { checkContrast, failures } from "../../../src/design/contrast.ts";
import { ACCENTS, accentColors, GROUNDS, lookOf } from "../../../src/design/look.ts";
import { PICTURE_PARTS, PICTURES, SCHEMES } from "../../../src/design/schemes.ts";
import { type Colors, THEME_NAMES } from "../../../src/design/tokens.ts";
import { looksLikeAlarm } from "../../../src/edit/near-alarm.ts";

const look = (...layers: unknown[]) => mergeSettings(...layers).look;
const PLAIN = { theme: null, accent: null, textScale: 1, language: null, wishes: "" };

test("the grounds of the first load are the colours of the themes", () => {
  assert.deepEqual([...GROUNDS.keys()], [...THEME_NAMES]);
  for (const theme of THEME_NAMES)
    assert.deepEqual(GROUNDS.get(theme), [
      colors[theme]["surface-page"],
      colors[theme]["surface-card"],
      colors[theme]["surface-control"],
    ]);
});

/** Every hue in steps, in full, dark, light and dull, and the greys. */
function manyColors(): string[] {
  const parts = ["00", "33", "66", "80", "99", "cc", "ff"];
  return parts.flatMap((a) => parts.flatMap((b) => parts.map((c) => `#${a}${b}${c}`)));
}

test("every rule of CONTRAST_RULES passes with every colour a person can choose", () => {
  const wrong = new Set<string>();
  for (const chosen of [...manyColors(), ...SCHEMES.map((scheme) => scheme.accent)]) {
    if (chosen === "theme") continue;
    const all = Object.fromEntries(
      THEME_NAMES.map((theme) => {
        const own = accentColors(theme, chosen);
        const accents = Object.fromEntries(ACCENTS.map((name, at) => [name, own[at] as string]));
        return [theme, { ...colors[theme], ...accents }];
      }),
    ) as unknown as Colors;
    for (const row of failures(checkContrast(all)))
      wrong.add(`${chosen} ${row.theme} ${row.fg} on ${row.bg} ${row.over ?? ""} ${row.ratio}`);
  }
  assert.deepEqual([...wrong].slice(0, 20), []);
});

test("a colour that can be read already stays exactly what a person chose", () => {
  assert.equal(accentColors("black", "#4fb3e8")[0], "rgb(79,179,232)");
  assert.equal(accentColors("white", "#2563c9")[0], "rgb(37,99,201)");
  assert.notEqual(accentColors("black", "#000080")[0], "rgb(0,0,128)");
});

test("the highest layer that says something decides, key by key", () => {
  const house = { theme: "white", accent: "#112233", text_scale: 120, high_contrast: true };
  assert.deepEqual(look(house, { theme: "grey", high_contrast: false, reduce_motion: true }), {
    theme: "grey",
    accent: "#112233",
    textScale: 1.2,
    language: null,
    wishes: "reduce_motion",
  });
  assert.equal(look({ language: "nl" }).language, "nl");
  // A person can go back to the language of their profile.
  assert.equal(look({ language: "nl" }, { language: "home_assistant" }).language, null);
  // A person can go back to what the device and the theme say, over a choice of the house.
  assert.deepEqual(look(house, { theme: "device", accent: "theme", text_scale: 100 }), {
    ...PLAIN,
    wishes: "high_contrast",
  });
});

test("what is not a theme, a colour, a number or true is as if it was not there", () => {
  const hostile: unknown[] = [
    "__proto__",
    "constructor",
    "black;}",
    "url(x)",
    "#12345",
    "#1234567",
    "#12345g",
    "#112233\n",
    "red",
    "",
    true,
    {},
    [],
    ["black"],
    ["nl"],
    "nl\n",
  ];
  for (const value of hostile)
    assert.deepEqual(
      look({ theme: value, accent: value, text_scale: value, language: value }),
      PLAIN,
    );
  for (const value of ["true", 1, {}, []])
    assert.deepEqual(look({ high_contrast: value, extra_labels: value }), PLAIN);
  assert.deepEqual(
    lookOf(() => null),
    PLAIN,
  );
  assert.equal(typeof look({ accent: ["#112233"] }).accent, "string");
  assert.equal(look({ text_scale: 1e9 }).textScale, 2);
  assert.equal(look({ text_scale: -5 }).textScale, 0.8);
});

test("a font is one of the names on the list, and part of how a person reads", () => {
  assert.equal(look({ font: "legible", high_contrast: true }).wishes, "high_contrast legible");
  assert.equal(look({ font: "round" }).wishes, "round");
  // A person can go back to the font of the device, over a choice of the house.
  assert.deepEqual(look({ font: "round" }, { font: "standard" }), PLAIN);
  for (const value of [
    "Arial",
    "legible, serif",
    "url(https://x/y.woff2)",
    "Round",
    "",
    true,
    ["round"],
    {},
  ])
    assert.deepEqual(look({ font: value }), PLAIN);
});

test("no press while a font arrives, as long as when tiles move", () => {
  const read = (path: string) =>
    readFileSync(new URL(`../../../src/${path}`, import.meta.url), "utf8");
  const number = (text: string, name: string) =>
    new RegExp(`export const ${name} = (\\d+);`).exec(text)?.[1];
  const hold = number(read("design/fonts.ts"), "HOLD_MS");
  assert.ok(hold);
  assert.equal(hold, number(read("pages/keep-place.ts"), "MOVED_MS"));
});

test("red says alarm, so it is no colour for what is on, and orange and pink are", () => {
  for (const red of ["#ff0000", "#ff4d4d", "#c62828", "#e02020", "#8b0000", "#ff2a00"])
    assert.ok(looksLikeAlarm(red), red);
  for (const other of ["#ff8a1f", "#e91e8c", "#8a5a44", "#2563c9", "#3f7d4e", "#808080", "#0a0000"])
    assert.ok(!looksLikeAlarm(other), other);
  // The alarm of every theme itself.
  for (const theme of THEME_NAMES) assert.ok(looksLikeAlarm(colors[theme].alarm), theme);
  for (const scheme of SCHEMES)
    assert.ok(scheme.accent === "theme" || !looksLikeAlarm(scheme.accent), scheme.id);
  // The accent of a theme follows the rule for a colour of a person's own.
  for (const theme of THEME_NAMES) assert.ok(!looksLikeAlarm(colors[theme].accent), theme);
});

test("the pictures of the schemes have the colours of the themes", () => {
  for (const theme of THEME_NAMES)
    assert.deepEqual(
      PICTURES[theme],
      PICTURE_PARTS.map((part) => colors[theme][part]),
    );
});
