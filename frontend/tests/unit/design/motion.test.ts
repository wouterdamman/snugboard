import assert from "node:assert/strict";
import { test } from "node:test";
import { css } from "lit";
import {
  motion,
  motionOnly,
  motionOnlyText,
  REDUCED_MOTION_GUARD,
} from "../../../src/design/motion.ts";
import { DURATION_NAMES, EASING_NAMES } from "../../../src/design/tokens.ts";

test("motion values match the table", () => {
  assert.deepEqual(motion.duration, { fast: 120, normal: 200, slow: 320 });
  assert.deepEqual(motion.easing, { standard: "cubic-bezier(0.2, 0, 0, 1)" });
});

test("every token name has a value, and nothing extra", () => {
  assert.deepEqual(Object.keys(motion.duration).sort(), [...DURATION_NAMES].sort());
  assert.deepEqual(Object.keys(motion.easing).sort(), [...EASING_NAMES].sort());
});

test("durations strictly increase and sit between 50 and 500 ms", () => {
  const values = DURATION_NAMES.map((name) => motion.duration[name]);
  for (const value of values) {
    assert.ok(value >= 50 && value <= 500, `${value} ms is outside 50..500`);
  }
  assert.equal(new Set(values).size, values.length);
  assert.deepEqual(
    [...values].sort((a, b) => a - b),
    values,
  );
});

test("motionOnlyText puts the css inside the no-preference guard", () => {
  const text = motionOnlyText("a{transition:none}");
  assert.ok(text.startsWith(`${REDUCED_MOTION_GUARD} {`), text);
  assert.ok(text.includes("a{transition:none}"), text);
  assert.ok(text.endsWith("}"), text);
});

test("motionOnly keeps the guard in the Lit css result", () => {
  const result = motionOnly(css`
    .x {
      transition: opacity 1s;
    }
  `).cssText;
  assert.ok(result.includes(REDUCED_MOTION_GUARD), result);
  assert.ok(result.includes("transition: opacity 1s"), result);
});
