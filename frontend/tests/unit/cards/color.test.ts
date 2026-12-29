// The colour parser (contract 1.3, section 8, threat T09): data in, numbers out, our text back.
import assert from "node:assert/strict";
import { test } from "node:test";
import { applyColor, cssColor, parseColor } from "../../../src/cards/base/color.ts";

test("a list of three numbers becomes whole numbers", () => {
  assert.deepEqual(parseColor([255, 120, 0]), { r: 255, g: 120, b: 0 });
  assert.deepEqual(parseColor([0, 0, 0]), { r: 0, g: 0, b: 0 });
  assert.deepEqual(parseColor([12.4, 12.5, 254.6]), { r: 12, g: 13, b: 255 });
});

test("hex in both lengths, any case", () => {
  assert.deepEqual(parseColor("#ff7800"), { r: 255, g: 120, b: 0 });
  assert.deepEqual(parseColor("#FF7800"), { r: 255, g: 120, b: 0 });
  assert.deepEqual(parseColor("#f80"), { r: 255, g: 136, b: 0 });
  assert.deepEqual(parseColor("#000"), { r: 0, g: 0, b: 0 });
});

test("everything else is null", () => {
  const bad: unknown[] = [
    "red",
    "rgb(1,2,3)",
    "rgba(1,2,3,0.5)",
    "hsl(1,2%,3%)",
    "var(--x)",
    "url(//evil.example/x.png)",
    "red; background:url(//evil.example/x)",
    "#ff7800; background:url(//x)",
    "#ff7800 ",
    " #ff7800",
    "#ff78",
    "#ff78001",
    "#ff7800ff",
    "#gg0000",
    "ff7800",
    "#ff\n7800",
    "#ff7800\n",
    "",
    "#",
    "\u0000",
    [],
    [1, 2],
    [1, 2, 3, 4],
    [1, 2, "3"],
    ["1", "2", "3"],
    [256, 0, 0],
    [-1, 0, 0],
    [Number.NaN, 0, 0],
    [Number.POSITIVE_INFINITY, 0, 0],
    [null, 0, 0],
    [undefined, 0, 0],
    [[1], 2, 3],
    [{ valueOf: () => 1 }, 2, 3],
    { r: 1, g: 2, b: 3 },
    null,
    undefined,
    0,
    16_711_680,
    true,
    new String("#ff0000"),
    Symbol("x"),
    "#".padEnd(100_000, "f"),
  ];
  for (const value of bad) assert.equal(parseColor(value), null, JSON.stringify(value));
});

test("the text is written from numbers: only # and hex digits can come out", () => {
  assert.equal(cssColor({ r: 255, g: 120, b: 0 }), "#ff7800");
  assert.equal(cssColor({ r: 0, g: 0, b: 0 }), "#000000");
  assert.equal(cssColor({ r: 1, g: 2, b: 3 }), "#010203");
  for (const value of [[255, 255, 255], "#fff", [0.2, 0.7, 254.2]]) {
    const color = parseColor(value);
    assert.ok(color);
    assert.match(cssColor(color), /^#[0-9a-f]{6}$/);
  }
});

test("applyColor sets one custom property of ours and nothing else", () => {
  const calls: string[][] = [];
  const element = {
    style: {
      setProperty: (name: string, value: string) => calls.push(["set", name, value]),
      removeProperty: (name: string) => calls.push(["remove", name]),
    },
  } as unknown as HTMLElement;
  applyColor(element, "--sb-card-color", parseColor([255, 120, 0]));
  applyColor(element, "--sb-card-color", parseColor("red; background:url(//x)"));
  assert.deepEqual(calls, [
    ["set", "--sb-card-color", "#ff7800"],
    ["remove", "--sb-card-color"],
  ]);
});
