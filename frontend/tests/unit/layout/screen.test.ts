import assert from "node:assert/strict";
import { test } from "node:test";
import { scales } from "../../../src/design/scales.ts";
import {
  parseScreenChoice,
  SCREEN_CHOICES,
  SETTLE_MARGIN,
  screenTypeFor,
  settleScreenType,
} from "../../../src/layout/screen.ts";

test("below 600 a phone, below 1024 a tablet, else a desktop, from the tokens", () => {
  const { tablet, desktop } = scales.breakpoint;
  assert.equal(screenTypeFor(320), "phone");
  assert.equal(screenTypeFor(tablet - 1), "phone");
  assert.equal(screenTypeFor(tablet), "tablet");
  assert.equal(screenTypeFor(desktop - 1), "tablet");
  assert.equal(screenTypeFor(desktop), "desktop");
  assert.equal(screenTypeFor(4000), "desktop");
  assert.equal(tablet, 600);
  assert.equal(desktop, 1024);
});

test("a width that is not a usable number is a phone", () => {
  for (const width of [0, -5, Number.NaN, Number.NEGATIVE_INFINITY]) {
    assert.equal(screenTypeFor(width), "phone");
  }
});

test("only the four words are a choice; everything else is auto", () => {
  assert.deepEqual([...SCREEN_CHOICES], ["auto", "phone", "tablet", "desktop"]);
  for (const word of SCREEN_CHOICES) assert.equal(parseScreenChoice(word), word);
  const hostile = [
    null,
    undefined,
    42,
    {},
    [],
    "",
    " tablet",
    "Tablet",
    "TABLET",
    "tablet\n",
    "phone,tablet",
    "__proto__",
    "constructor",
    "toString",
    "<img src=x onerror=alert(1)>",
    "x".repeat(100_000),
  ];
  for (const value of hostile) assert.equal(parseScreenChoice(value), "auto");
});

test("a width inside the band around a border keeps the type it has", () => {
  const border = scales.breakpoint.tablet;
  for (let width = border - SETTLE_MARGIN + 1; width < border + SETTLE_MARGIN; width += 1) {
    assert.equal(settleScreenType("phone", width, SETTLE_MARGIN), "phone");
    assert.equal(settleScreenType("tablet", width, SETTLE_MARGIN), "tablet");
  }
});

test("a width beyond the band changes the type, in both directions", () => {
  const border = scales.breakpoint.tablet;
  assert.equal(settleScreenType("phone", border + SETTLE_MARGIN, SETTLE_MARGIN), "tablet");
  assert.equal(settleScreenType("tablet", border - SETTLE_MARGIN - 1, SETTLE_MARGIN), "phone");
  const wide = scales.breakpoint.desktop;
  assert.equal(settleScreenType("tablet", wide + SETTLE_MARGIN, SETTLE_MARGIN), "desktop");
  assert.equal(settleScreenType("desktop", wide - SETTLE_MARGIN - 1, SETTLE_MARGIN), "tablet");
  // A big jump over two borders is not held back.
  assert.equal(settleScreenType("phone", 1600, SETTLE_MARGIN), "desktop");
});

test("a width that jumps by a scroll bar around a border never flips for ever", () => {
  const border = scales.breakpoint.tablet;
  let type = settleScreenType("phone", border + 3, SETTLE_MARGIN); // stays phone
  let changes = 0;
  for (let i = 0; i < 100; i += 1) {
    const next = settleScreenType(type, i % 2 === 0 ? border - 8 : border + 8, SETTLE_MARGIN);
    if (next !== type) changes += 1;
    type = next;
  }
  assert.equal(changes, 0);
});
