import assert from "node:assert/strict";
import { test } from "node:test";
import { scales } from "../../../src/design/scales.ts";
import {
  FONT_SIZE_NAMES,
  FONT_WEIGHT_NAMES,
  HEIGHT_NAMES,
  ICON_SIZE_NAMES,
  LINE_NAMES,
  RADIUS_NAMES,
  SPACE_STEPS,
  TRACKING_NAMES,
} from "../../../src/design/tokens.ts";

const SYSTEM_FONT_STACK =
  '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, system-ui, sans-serif';

function assertSameNames(actual: readonly string[], expected: readonly string[], what: string) {
  assert.deepEqual(
    [...actual].sort(),
    [...expected].sort(),
    `${what}: the scale must have exactly the names of the token list`,
  );
}

test("scale values match the contract table", () => {
  assert.deepEqual(scales.space, { 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 7: 32 });
  assert.deepEqual(scales.radius, { card: 20, control: 14, inner: 10, round: "50%" });
  assert.deepEqual(scales.height, {
    control: 52,
    segment: 44,
    row: 48,
    "row-large": 64,
    "tap-min": 44,
    "tile-phone": 88,
    "tile-tablet": 118,
    "tile-wide": 52,
  });
  assert.equal(scales.fontFamily, SYSTEM_FONT_STACK);
  assert.deepEqual(scales.fontSize, {
    label: 12,
    meta: 13,
    body: 15,
    "row-title": 16,
    "number-small": 24,
    "page-title": 32,
    "number-hero": 48,
  });
  assert.deepEqual(scales.fontWeight, { light: 300, regular: 400, strong: 600 });
  assert.deepEqual(scales.tracking, { number: -0.02, label: 0.04 });
  assert.deepEqual(scales.line, { hairline: 1, strong: 2, "ring-width": 2, "ring-offset": 2 });
  assert.deepEqual(scales.iconSize, { small: 16, medium: 20, large: 24 });
  assert.deepEqual(scales.breakpoint, { tablet: 600, desktop: 1024 });
});

test("every name of the token lists has a value and nothing extra", () => {
  assertSameNames(Object.keys(scales.space), SPACE_STEPS, "space");
  assertSameNames(Object.keys(scales.radius), RADIUS_NAMES, "radius");
  assertSameNames(Object.keys(scales.height), HEIGHT_NAMES, "height");
  assertSameNames(Object.keys(scales.fontSize), FONT_SIZE_NAMES, "fontSize");
  assertSameNames(Object.keys(scales.fontWeight), FONT_WEIGHT_NAMES, "fontWeight");
  assertSameNames(Object.keys(scales.tracking), TRACKING_NAMES, "tracking");
  assertSameNames(Object.keys(scales.line), LINE_NAMES, "line");
  assertSameNames(Object.keys(scales.iconSize), ICON_SIZE_NAMES, "iconSize");
  assertSameNames(Object.keys(scales.breakpoint), ["tablet", "desktop"], "breakpoint");
});

test("the space scale is strictly increasing", () => {
  const values = SPACE_STEPS.map((step) => scales.space[step]);
  for (let i = 1; i < values.length; i += 1) {
    assert.ok((values[i] ?? 0) > (values[i - 1] ?? 0), `space ${SPACE_STEPS[i]} must be larger`);
  }
});

test("tap targets and controls are at least 44 px high", () => {
  assert.ok(scales.height["tap-min"] >= 44, "tap-min must be at least 44");
  for (const name of [
    "control",
    "segment",
    "row",
    "row-large",
    "tile-phone",
    "tile-tablet",
    "tile-wide",
  ] as const) {
    assert.ok(scales.height[name] >= 44, `height ${name} must be at least 44`);
  }
});

test("the font family is the system stack only (decision 0008)", () => {
  assert.equal(scales.fontFamily, SYSTEM_FONT_STACK);
});
