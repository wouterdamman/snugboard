import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanName, isEntityId, MAX_NAME_LENGTH, parseDecimal } from "../../../src/home/text.ts";

const chars = (text: string) => Array.from(text).length;

test("a right-to-left override and zero-width characters are removed", () => {
  assert.equal(cleanName("Hall\u202E lamp"), "Hall lamp");
  assert.equal(cleanName("All\u200B doors\u200D locked\ufeff"), "All doors locked");
  assert.equal(cleanName("a\u2066b\u2069c\u061cd\u200ee\u200ff"), "abcdef");
  // Invisible tag characters carry text that nobody sees.
  assert.equal(cleanName("lamp\u{e0041}\u{e0042}"), "lamp");
});

test("control characters are removed and a tab or a line break is a space", () => {
  assert.equal(cleanName("a\u0000b\u0007c\u007fd\u009fe"), "abcde");
  assert.equal(cleanName("one\ttwo\nthree\r\nfour"), "one two three four");
});

test("a run of white space becomes one space and the ends are trimmed", () => {
  assert.equal(cleanName("  a   b \u00a0\u3000 c  "), "a b c");
  assert.equal(cleanName("a \u200b b"), "a b");
});

test("nothing left gives null, and so does anything that is not a text", () => {
  for (const value of ["", "   ", "\u200b\u202e", "\u0000\u0001"]) {
    assert.equal(cleanName(value), null, JSON.stringify(value));
  }
  for (const value of [null, undefined, 5, true, {}, [], ["a"], new String("a")]) {
    assert.equal(cleanName(value), null, String(value));
  }
});

test("a name is cut at 80 characters", () => {
  assert.equal(MAX_NAME_LENGTH, 80);
  assert.equal(chars(cleanName("x".repeat(100_000)) as string), 80);
  assert.equal(cleanName("x".repeat(80)), "x".repeat(80));
  assert.equal(cleanName("x".repeat(81)), "x".repeat(80));
  assert.equal(chars(cleanName("\u{1f600}".repeat(5000)) as string), 80);
  // A cut that leaves a space at the end does not keep it.
  assert.equal(cleanName(`${"x".repeat(79)} y`), "x".repeat(79));
  // A huge name costs little: it is cut before the work starts.
  const started = Date.now();
  cleanName("a ".repeat(5_000_000));
  assert.ok(Date.now() - started < 500);
});

test("the cut never splits a character", () => {
  // The 80th character is made of two UTF-16 units.
  const emoji = cleanName(`${"x".repeat(79)}\u{1f600}more`) as string;
  assert.equal(chars(emoji), 80);
  assert.ok(emoji.endsWith("\u{1f600}"));
  assert.doesNotMatch(emoji, /[\ud800-\udbff](?![\udc00-\udfff])/);
  // A letter and its accent (two code points) stay together or both go.
  const accent = cleanName(`${"x".repeat(79)}e\u0301`) as string;
  assert.equal(accent, "x".repeat(79));
  const emojiWithTone = cleanName(`${"x".repeat(79)}\u{1f44d}\u{1f3fd}`) as string;
  assert.equal(emojiWithTone, "x".repeat(79));
  const selector = cleanName(`${"x".repeat(79)}\u2764\ufe0f`) as string;
  assert.equal(selector, "x".repeat(79));
});

test("a lone surrogate is removed", () => {
  assert.equal(cleanName("a\ud800b"), "ab");
  assert.equal(cleanName("a\udc00b"), "ab");
  assert.equal(cleanName("\ud83d"), null);
});

test("cleaning twice gives the same name", () => {
  for (const value of ["Hall\u202E lamp", "a\u200b  b", "x".repeat(200), "\u{1f600}".repeat(100)]) {
    const once = cleanName(value);
    assert.equal(cleanName(once), once);
  }
});

test("an entity id has a domain, a dot and an object id, in lower case", () => {
  for (const id of ["light.lamp", "sensor.temp_2", "light.__proto__"]) {
    assert.ok(isEntityId(id), id);
  }
  for (const id of [
    "",
    "light",
    ".lamp",
    "light.",
    "Light.lamp",
    "light.lamp ",
    "light.la mp",
    "a.b.c",
    "light.<img>",
    `light.${"x".repeat(300)}`,
    5,
    null,
  ]) {
    assert.ok(!isEntityId(id), String(id));
  }
});

test("a state is a number only when it is a plain decimal", () => {
  assert.equal(parseDecimal("21.5"), 21.5);
  assert.equal(parseDecimal("-5"), -5);
  assert.equal(parseDecimal("+3.25"), 3.25);
  for (const text of [
    "",
    " ",
    "1e3",
    "0x1F",
    "NaN",
    "Infinity",
    "21,5",
    ".5",
    "21.",
    " 21",
    "0".repeat(100),
  ]) {
    assert.equal(parseDecimal(text), null, JSON.stringify(text));
  }
  assert.equal(parseDecimal(21), null);
  assert.equal(parseDecimal(undefined), null);
});
