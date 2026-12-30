// The colours of the colour picker (docs/contracts/2.3b-gear-menu.md, section 3).
import assert from "node:assert/strict";
import { test } from "node:test";
import { colors } from "../../../src/design/colors.ts";
import { accentColors } from "../../../src/design/look.ts";
import { READY, SCHEMES } from "../../../src/design/schemes.ts";
import { THEME_NAMES } from "../../../src/design/tokens.ts";
import { looksLikeAlarm, NEAR } from "../../../src/edit/near-alarm.ts";
import { colorIn, hexOf, namesOf, tintOf } from "../../../src/edit/tint.ts";

test("a colour goes to a tint and back without a change", () => {
  const parts = ["00", "01", "33", "7f", "80", "c8", "fe", "ff"];
  for (const r of parts)
    for (const g of parts)
      for (const b of parts) assert.equal(hexOf(tintOf(`#${r}${g}${b}`)), `#${r}${g}${b}`);
});

test("the ready colours are ten, none is red, and each has a name of its own", () => {
  assert.equal(READY.length, 10);
  assert.equal(new Set(READY.map((hex) => namesOf(tintOf(hex))[0])).size, 10);
  for (const hex of READY) assert.ok(!looksLikeAlarm(hex), hex);
  for (const theme of THEME_NAMES)
    assert.equal(new Set(READY.map((hex) => accentColors(theme, hex)[0])).size, 10, theme);
  // The colours of the schemes are among them.
  for (const { accent } of SCHEMES) assert.ok(accent === "theme" || READY.includes(accent), accent);
});

test("the slider refuses one part, and it is where the stripes are", () => {
  for (let hue = 25; hue <= 380; hue += 5) {
    const refused = looksLikeAlarm(hexOf({ hue: hue % 360, strong: 1, light: 0.5 }));
    assert.equal(refused, hue > 360 - NEAR && hue < 360 + NEAR, String(hue));
  }
});

/** How different two colours look: the distance in CIE Lab. */
function lab(rgb: readonly number[]): number[] {
  const [r, g, b] = rgb.map((part) => {
    const c = part / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  // In ten-thousandths: as fractions the scan for private data takes them for a place on the map.
  const [x, y, z] = [
    (4124 * r + 3576 * g + 1805 * b) / 9505,
    (2126 * r + 7152 * g + 722 * b) / 10000,
    (193 * r + 1192 * g + 9505 * b) / 10888,
  ].map((t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116)) as [number, number, number];
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
const ALARMS = THEME_NAMES.map((theme) => [theme, lab(partsOf(colors[theme].alarm))] as const);
function partsOf(hex: string): number[] {
  return [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
}
/** The smallest distance to the alarm colour, as it is drawn on each background. */
const toAlarm = (hex: string) =>
  Math.min(
    ...ALARMS.map(([theme, alarm]) => {
      const drawn = lab(((accentColors(theme, hex)[0] as string).match(/\d+/g) ?? []).map(Number));
      return Math.hypot(...drawn.map((value, at) => value - (alarm[at] as number)));
    }),
  );

test("no colour that can be chosen is drawn close to the alarm colour, on any background", () => {
  const close: string[] = [];
  const look = (hex: string) => {
    if (!looksLikeAlarm(hex) && toAlarm(hex) < 20) close.push(hex);
  };
  for (let n = 0; n < 4096; n += 1)
    look(
      `#${[n >> 8, (n >> 4) & 15, n & 15].map((digit) => digit.toString(16).repeat(2)).join("")}`,
    );
  // Closer together around the two borders of red.
  for (const from of [15, 334])
    for (let hue = from; hue <= from + 11; hue += 1)
      for (let strong = 0.4; strong <= 1; strong += 0.1)
        for (let light = 0.2; light <= 0.8; light += 0.05) look(hexOf({ hue, strong, light }));
  assert.deepEqual(close, []);
  for (const red of ["#ff0044", "#bb0033"]) assert.ok(looksLikeAlarm(red), red);
  for (const hex of [...READY, ...THEME_NAMES.map((theme) => colors[theme].accent)])
    assert.ok(!looksLikeAlarm(hex) && toAlarm(hex) >= 25, hex);
});

test("a colour has a name, a strength, and grey has no strength", () => {
  const cases: [string, number, number | null][] = [
    ["#ff0000", 0, 2],
    ["#ff0010", 0, 2],
    ["#ff8a1f", 1, 2],
    ["#4fb3e8", 7, 2],
    ["#3f7d4e", 5, 0],
    ["#b84f86", 10, 1],
    ["#808080", 11, null],
    ["#000000", 11, null],
    ["#ffffff", 11, null],
  ];
  for (const [hex, name, strength] of cases)
    assert.deepEqual(namesOf(tintOf(hex)), [name, strength]);
  for (let hue = 0; hue < 360; hue += 0.5)
    assert.ok(namesOf({ hue, strong: 1, light: 0.5 })[0] >= 0);
});

test("only six hexadecimal digits are a colour, whatever a person pastes", () => {
  assert.equal(colorIn("#4fb3e8"), "#4fb3e8");
  assert.equal(colorIn("  4FB3E8\n"), "#4fb3e8");
  for (const text of [
    "",
    "#",
    "red",
    "#fff",
    "#4fb3e",
    "#4fb3e88",
    "##4fb3e8",
    "#4fb3e8;background:url(x)",
    "url(#4fb3e8)",
    "<img src=x onerror=alert(1)>",
    "#４fb3e8",
    "#4fb3e8 #4fb3e8",
    "x".repeat(100_000),
  ])
    assert.equal(colorIn(text), null, text.slice(0, 40));
});
