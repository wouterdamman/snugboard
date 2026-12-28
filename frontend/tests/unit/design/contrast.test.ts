import assert from "node:assert/strict";
import { test } from "node:test";
import {
  composite,
  contrastRatio,
  parseColor,
  relativeLuminance,
} from "../../../src/design/contrast.ts";

const WHITE = parseColor("#ffffff");
const BLACK = parseColor("#000000");

test("black on white is 21 and white on white is 1 (WCAG 2.x)", () => {
  assert.ok(Math.abs(contrastRatio(BLACK, WHITE) - 21) < 1e-9);
  assert.equal(contrastRatio(WHITE, WHITE), 1);
});

test("#777777 on white is about 4.48 and fails 4.5", () => {
  const ratio = contrastRatio(parseColor("#777777"), WHITE);
  assert.ok(ratio > 4.47 && ratio < 4.49, `ratio ${ratio}`);
  assert.ok(ratio < 4.5);
});

test("#767676 on white is about 4.54 and passes 4.5", () => {
  const ratio = contrastRatio(parseColor("#767676"), WHITE);
  assert.ok(ratio > 4.53 && ratio < 4.55, `ratio ${ratio}`);
  assert.ok(ratio >= 4.5);
});

test("#808080 on black is about 5.32", () => {
  const ratio = contrastRatio(parseColor("#808080"), BLACK);
  assert.ok(ratio > 5.31 && ratio < 5.33, `ratio ${ratio}`);
});

test("contrast ratio is symmetric", () => {
  const a = parseColor("#ff8a1f");
  const b = parseColor("#1a1a1a");
  assert.equal(contrastRatio(a, b), contrastRatio(b, a));
});

test("relative luminance of white is 1 and of black is 0", () => {
  assert.ok(Math.abs(relativeLuminance(WHITE) - 1) < 1e-9);
  assert.equal(relativeLuminance(BLACK), 0);
});

test("rgba(0, 0, 0, 0.5) composited over white is #808080", () => {
  const result = composite(parseColor("rgba(0, 0, 0, 0.5)"), WHITE);
  assert.equal(Math.round(result.r), 128);
  assert.equal(Math.round(result.g), 128);
  assert.equal(Math.round(result.b), 128);
  assert.equal(result.a, 1);
});

test("parseColor handles #rgb, #rrggbb, rgba and rgb, and throws on anything else", () => {
  assert.deepEqual(parseColor("#fff"), { r: 255, g: 255, b: 255, a: 1 });
  assert.deepEqual(parseColor("#1a2b3c"), { r: 26, g: 43, b: 60, a: 1 });
  assert.deepEqual(parseColor("rgba(255, 138, 31, 0.14)"), { r: 255, g: 138, b: 31, a: 0.14 });
  assert.deepEqual(parseColor("rgb(10, 20, 30)"), { r: 10, g: 20, b: 30, a: 1 });
  assert.throws(() => parseColor("red"), /not understood/);
  assert.throws(() => parseColor("#ggg"));
  assert.throws(() => parseColor("rgba(0, 0, 0, 2)"));
});
