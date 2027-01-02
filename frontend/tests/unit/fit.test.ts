// How much of Now and of the controls shows (docs/contracts/3.2-modules.md, section 7). Invented sizes only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { type Columns, fit, heightOf, isShown, type Pieces } from "../../src/modules/fit.ts";
import { keepFitted, keepFolds, readFitted, readFolds } from "../../src/modules/kept-folds.ts";

const list = (heights: readonly number[], warns: readonly number[] = [], columns = 1): Pieces => ({
  all: heights.map((height, at) => ({ height, warns: warns.includes(at) })),
  columns,
  gap: 10,
  around: 40,
});
const seven = list(Array(7).fill(50), [], 2);
const four = list([100, 200, 60, 60]);
const at = (columns: Columns, height: number, more: object = {}) =>
  fit({ columns, height, rooms: 300, now: seven, controls: four, ...more });

test("a list is as high as its rows, the air between them and what is around it", () => {
  assert.equal(heightOf(four, 4), 40 + 420 + 30);
  assert.equal(heightOf(four, 0), 40);
  assert.equal(heightOf(seven, 7), 40 + 200 + 30);
  assert.equal(heightOf(seven, 3), 40 + 100 + 10);
  assert.equal(heightOf(list([50, 70], [1]), 0), 110);
});

test("the controls give way first, one by one from the last, and then Now by two", () => {
  const all = 270 + 300 + 490;
  assert.deepEqual(at(1, all), { now: 7, controls: 4 });
  assert.deepEqual(at(1, all - 1), { now: 7, controls: 3 });
  assert.deepEqual(at(1, all - 71), { now: 7, controls: 2 });
  assert.deepEqual(at(1, 610), { now: 7, controls: 0 });
  assert.deepEqual(at(1, 609), { now: 6, controls: 0 });
  assert.deepEqual(at(1, 549), { now: 4, controls: 0 });
  // The rooms never give way, and Now keeps two.
  assert.deepEqual(at(1, 10), { now: 2, controls: 0 });
});

test("beside each other a list only folds when it is higher than the screen and the rooms", () => {
  assert.deepEqual(at(3, 490), { now: 7, controls: 4 });
  assert.deepEqual(at(3, 489), { now: 7, controls: 3 });
  assert.deepEqual(at(3, 200, { rooms: 900 }), { now: 7, controls: 4 });
  // In two columns the controls stand under the rooms.
  assert.deepEqual(at(2, 790), { now: 7, controls: 4 });
  assert.deepEqual(at(2, 789), { now: 7, controls: 3 });
  assert.deepEqual(at(2, 269, { rooms: 100 }), { now: 6, controls: 1 });
});

test("a warning always shows, and what a person chose wins", () => {
  const controls = list([100, 200, 60, 60], [3]);
  const shown = at(1, 10, { controls });
  assert.deepEqual(shown, { now: 2, controls: 0 });
  assert.equal(isShown(3, shown.controls, { warns: true }), true);
  assert.equal(isShown(2, shown.controls, { warns: false }), false);
  const warned = list(Array(7).fill(50), [0, 1, 2], 2);
  assert.equal(at(1, 10, { now: warned }).now, 3);
  assert.deepEqual(at(1, 10, { chosen: { controls: 4 } }), { now: 2, controls: 4 });
  assert.deepEqual(at(1, 9999, { chosen: { now: 2, controls: 0 } }), { now: 2, controls: 0 });
});

test("the same heights always give the same answer, and more height never shows less", () => {
  let before = at(1, 0);
  for (let height = 0; height < 1200; height += 7) {
    const next = at(1, height);
    assert.deepEqual(at(1, height), next);
    assert.ok(next.now >= before.now && next.controls >= before.controls, String(height));
    before = next;
  }
});

test("the kept choice is read as hostile input, and a device that keeps nothing works", () => {
  const kept = new Map<string, string>();
  const storage = {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
  };
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: storage });
  assert.deepEqual(readFolds(), { now: undefined, controls: undefined });
  keepFolds({ now: false, controls: true });
  assert.deepEqual(readFolds(), { now: false, controls: true });
  // What fitted the last time counts for that screen only, and stays when somebody folds something.
  const all = Number.POSITIVE_INFINITY;
  keepFitted("1280,800", { now: all, controls: 3 });
  keepFolds({ now: true });
  assert.deepEqual(readFitted("1280,800"), { now: all, controls: 3 });
  assert.equal(readFitted("1280,799"), undefined);
  keepFitted("1280,800", { now: 2, controls: 0 });
  assert.deepEqual(readFolds(), { now: true, controls: undefined });
  assert.deepEqual(readFitted("1280,800"), { now: 2, controls: 0 });
  for (const fitted of [4, ["x"], ["x", -1, 2], ["x", 1, "2"], ["x", 1.5, 2], { 0: "x" }]) {
    kept.set("snugboard.folds", JSON.stringify({ fitted }));
    assert.equal(readFitted("x"), undefined, JSON.stringify(fitted));
  }
  for (const strange of ["", "5", "null", "{", '{"now":"yes","controls":1}', "[true]"]) {
    kept.set("snugboard.folds", strange);
    const { now, controls } = readFolds();
    assert.deepEqual([now, controls], [undefined, undefined], strange);
  }
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    get: () => {
      throw new Error("blocked");
    },
  });
  assert.deepEqual(readFolds(), { now: undefined, controls: undefined });
  keepFolds({ now: true });
  keepFitted("a", { now: 1, controls: 1 });
  assert.equal(readFitted("a"), undefined);
  Reflect.deleteProperty(globalThis, "localStorage");
});
