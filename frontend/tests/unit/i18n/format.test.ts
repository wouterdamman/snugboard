// Numbers, dates and "3 minutes ago" (contract 1.3, section 10), with and without
// Intl.RelativeTimeFormat, which the floor (Chrome 67 to 70) does not have.
import assert from "node:assert/strict";
import { test } from "node:test";
import { formatNumber } from "../../../src/i18n/format.ts";
import { formatDateTime } from "../../../src/i18n/format-date.ts";
import { formatMoment, formatRelative } from "../../../src/i18n/format-relative.ts";

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const NOW = Date.UTC(2026, 11, 29, 12, 0, 0);

/** Runs `fn` as if the browser had no Intl.RelativeTimeFormat. */
function withoutRelativeTimeFormat<T>(fn: () => T): T {
  const intl = Intl as unknown as { RelativeTimeFormat?: unknown };
  const saved = intl.RelativeTimeFormat;
  delete intl.RelativeTimeFormat;
  try {
    return fn();
  } finally {
    intl.RelativeTimeFormat = saved;
  }
}

test("formatNumber uses the language and a fixed count of digits", () => {
  assert.equal(formatNumber("en", 21.55, 1), "21.6");
  assert.equal(formatNumber("nl", 21.5, 1), "21,5");
  assert.equal(formatNumber("nl", 1234.5, 1), "1.234,5");
  assert.equal(formatNumber("en", 7), "7");
  assert.equal(formatNumber("en", 2, 2), "2.00");
  assert.equal(formatNumber("en", -0.4, 0), "0", "a minus zero reads 0");
});

test("no number anywhere shows a minus zero", () => {
  for (const language of ["en", "nl"]) {
    for (const [value, digits] of [
      [-0, 0],
      [-0.4, 0],
      [-0.04, 1],
      [-0.004, 2],
      [-0.00004, 4],
    ] as const) {
      const text = formatNumber(language, value, digits);
      assert.doesNotMatch(text, /^[-\u2212]/, `${value} with ${digits} digits gave ${text}`);
    }
  }
  assert.equal(formatNumber("en", -0.5, 0), "-1", "a real minus stays");
  assert.equal(formatNumber("en", -0.06, 1), "-0.1");
});

test("a moment says its year unless Home Assistant's time shows it is this year", () => {
  const then = Date.UTC(2025, 9, 3, 14, 5);
  const inYear = Date.UTC(2026, 2, 10, 14, 5);
  const now = Date.UTC(2026, 11, 29, 12, 0);
  for (const language of ["en", "nl"]) {
    assert.match(formatMoment(language, then, now), /2025/, "another year");
    assert.match(formatMoment(language, then), /2025/, "no clock: the year is said");
    assert.match(formatMoment(language, then, null), /2025/, "unknown clock: the year is said");
    assert.match(formatMoment(language, inYear), /2026/, "no clock, this year: the year is said");
    assert.doesNotMatch(formatMoment(language, inYear, now), /2026/, "this year: no year");
    assert.match(formatMoment(language, inYear, Number.NaN), /2026/, "a clock that is not a time");
  }
});

test("formatNumber gives a dash for what is not a finite number, and survives a hostile language", () => {
  for (const value of [Number.NaN, Number.POSITIVE_INFINITY, "5", null, undefined, {}]) {
    assert.equal(formatNumber("en", value as number), "\u2013");
  }
  for (const language of [
    "",
    "x-x-x-x-x-x-x-x-x-x",
    "\u0000",
    "__proto__",
    "en-u-nu-hanidec",
    "a".repeat(5000),
  ]) {
    assert.equal(formatNumber(language, 5), "5");
  }
  assert.equal(formatNumber("en", 1.234, 99), "1.2340", "digits are clamped");
  assert.equal(formatNumber("en", 1.234, -3), "1");
  assert.equal(formatNumber("en", 1.234, Number.NaN), "1");
});

test("formatDateTime writes the same moment in the language and zone asked", () => {
  const en = formatDateTime("en", NOW, "UTC");
  const nl = formatDateTime("nl", NOW, "UTC");
  assert.match(en, /Dec/);
  assert.match(en, /2026/);
  assert.match(nl, /dec/);
  assert.match(en, /12:00/);
  assert.notEqual(formatDateTime("en", NOW, "Pacific/Auckland"), en);
  // a time zone the browser does not know is ignored, never an error
  assert.equal(typeof formatDateTime("en", NOW, "Not/AZone"), "string");
  assert.notEqual(formatDateTime("en", NOW, "Not/AZone"), "\u2013");
});

test("formatDateTime gives a dash for a moment that is not one", () => {
  for (const value of [Number.NaN, Number.POSITIVE_INFINITY, 8.64e15 + 1, "x", null, undefined]) {
    assert.equal(formatDateTime("en", value as number), "\u2013");
  }
});

const cases: [string, number, string, string][] = [
  ["a few seconds is now", -10_000, "just now", "zojuist"],
  ["44 seconds is now", -44_000, "just now", "zojuist"],
  ["45 seconds is one minute", -45_000, "1 minute ago", "1 minuut geleden"],
  ["3 minutes", -3 * MIN - 20_000, "3 minutes ago", "3 minuten geleden"],
  ["59 minutes", -59 * MIN - 59_000, "59 minutes ago", "59 minuten geleden"],
  ["1 hour", -HOUR, "1 hour ago", "1 uur geleden"],
  ["5 hours", -5 * HOUR - 50 * MIN, "5 hours ago", "5 uur geleden"],
  ["1 day", -DAY, "1 day ago", "1 dag geleden"],
  ["3 days", -3 * DAY - 5 * HOUR, "3 days ago", "3 dagen geleden"],
  ["in 3 minutes", 3 * MIN + 10_000, "in 3 minutes", "over 3 minuten"],
  ["in 2 hours", 2 * HOUR + MIN, "in 2 hours", "over 2 uur"],
  ["in 2 days", 2 * DAY, "in 2 days", "over 2 dagen"],
];

test("the fallback words say it right, in both languages", () => {
  withoutRelativeTimeFormat(() => {
    assert.equal(typeof Intl.RelativeTimeFormat, "undefined", "the constructor is hidden");
    for (const [name, offset, en, nl] of cases) {
      assert.equal(formatRelative("en", NOW + offset, NOW), en, `en ${name}`);
      assert.equal(formatRelative("nl", NOW + offset, NOW), nl, `nl ${name}`);
    }
  });
});

test("with Intl.RelativeTimeFormat it says the same in the same units", () => {
  assert.equal(typeof Intl.RelativeTimeFormat, "function");
  for (const [name, offset, en] of cases) {
    const text = formatRelative("en", NOW + offset, NOW);
    if (offset > -45_000 && offset < 45_000) continue; // "now" has its own words
    assert.equal(text, en, name);
  }
  assert.match(formatRelative("nl", NOW - 3 * MIN, NOW), /3 min.*geleden/);
  assert.equal(formatRelative("en", NOW - 10_000, NOW), "just now");
});

test("formatRelative gives a dash for a value that is not a finite number", () => {
  for (const value of [Number.NaN, Number.POSITIVE_INFINITY, "5", null, undefined]) {
    assert.equal(formatRelative("en", value as number, NOW), "\u2013");
    assert.equal(formatRelative("en", NOW, value as number), "\u2013");
    withoutRelativeTimeFormat(() => {
      assert.equal(formatRelative("en", value as number, NOW), "\u2013");
    });
  }
});

test("formatRelative survives a hostile language, with and without the constructor", () => {
  for (const language of ["", "x-x-x-x-x-x-x-x", "\u0000", "a".repeat(3000)]) {
    assert.equal(formatRelative(language, NOW - 5 * MIN, NOW), "5 minutes ago");
    withoutRelativeTimeFormat(() => {
      assert.equal(formatRelative(language, NOW - 5 * MIN, NOW), "5 minutes ago");
    });
  }
});

test("a constructor that throws falls back to our own words", () => {
  const intl = Intl as unknown as { RelativeTimeFormat?: unknown };
  const saved = intl.RelativeTimeFormat;
  intl.RelativeTimeFormat = function broken() {
    throw new RangeError("no");
  };
  try {
    assert.equal(formatRelative("en", NOW - 5 * MIN, NOW), "5 minutes ago");
  } finally {
    intl.RelativeTimeFormat = saved;
  }
});
