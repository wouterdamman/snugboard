// The slider of a whole group: the difference stays, both ends, going back, and what a speaker answers.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  averageOf,
  Movement,
  TRIAL,
  type Volumes,
  volumesAt,
} from "../../src/modules/group-volume.ts";

const volumes = (...all: number[]): Volumes =>
  new Map(all.map((volume, at) => [`media_player.${at}`, volume]));
const list = (all: Volumes) => Array.from(all.values());

test("the table of the contract", () => {
  for (const [target, first, second] of [
    [40, 60, 20],
    [50, 70, 30],
    [90, 100, 80],
    [100, 100, 100],
    [20, 40, 0],
    [10, 20, 0],
    [0, 0, 0],
  ] as const)
    assert.deepEqual(list(volumesAt(volumes(60, 20), target)), [first, second], String(target));
});

test("the average is always what the slider says, in whole percents from 0 to 100", () => {
  for (const start of [
    [60, 20],
    [61, 20],
    [0, 100],
    [33, 34, 90],
    [5, 5, 5, 98],
    [0, 0],
    [7, 50, 51, 52, 53, 99],
  ])
    for (let target = 0; target <= 100; target += 1) {
      const got = list(volumesAt(volumes(...start), target));
      assert.equal(averageOf(volumes(...got)), target, `${start} at ${target}: ${got}`);
      assert.ok(got.every((one) => Number.isInteger(one) && one >= 0 && one <= 100));
      // Who was louder is never softer than the other.
      start.forEach((one, at) => {
        start.forEach((other, next) => {
          if (one > other) assert.ok((got[at] ?? 0) >= (got[next] ?? 0), `${start} at ${target}`);
        });
      });
    }
});

test("back at the start of one movement every speaker has its old volume", () => {
  const start = volumes(61, 20, 88);
  const movement = new Movement(start);
  const now = new Map(start);
  for (const target of [70, 100, 30, 0, 12, averageOf(start)])
    for (const [id, volume] of Array.from(movement.ask(target, 0))) now.set(id, volume);
  assert.deepEqual(list(now), [61, 20, 88]);
});

test("only who changes is asked", () => {
  const movement = new Movement(volumes(100, 50));
  assert.deepEqual(Array.from(movement.ask(80, 0)), [["media_player.1", 60]]);
  assert.equal(movement.ask(80, 1).size, 0);
});

test("answers that are late and rounded never let the difference drift, over twenty rounds", () => {
  const start = volumes(61, 24);
  const movement = new Movement(start);
  // These speakers know steps of 5 percent, and answer the question before.
  let heard = new Map(start);
  let before = new Map(start);
  let clock = 0;
  const from = averageOf(start);
  const way = [...Array(10).keys()].map((at) => from + at + 1);
  for (const target of [...way, ...way.slice(0, 9).reverse(), from]) {
    clock += 300;
    const asked = movement.ask(target, clock);
    heard = before;
    before = new Map(before);
    for (const [id, volume] of Array.from(asked)) before.set(id, Math.round(volume / 5) * 5);
    assert.equal(movement.goesOn(heard, clock + 50), true, String(target));
  }
  assert.deepEqual(list(movement.volumesFor(from)), [61, 24]);
  // Long after it the rounded answer is still its own.
  assert.equal(movement.goesOn(volumes(60, 25), clock + TRIAL.answerMs * 4), true);
});

test("somebody else ends the movement, but not within the time of an answer", () => {
  const movement = new Movement(volumes(60, 20));
  movement.ask(50, 1000);
  assert.equal(movement.goesOn(volumes(10, 30), 1000 + TRIAL.answerMs), true);
  assert.equal(movement.goesOn(volumes(70 - TRIAL.samePercent, 30), 1001 + TRIAL.answerMs), true);
  assert.equal(movement.goesOn(volumes(69 - TRIAL.samePercent, 30), 1001 + TRIAL.answerMs), false);
  // Nothing was asked yet: then a change is always somebody else.
  assert.equal(new Movement(volumes(60, 20)).goesOn(volumes(40, 20), 0), false);
});

test("a speaker that goes gets nothing more, and the others go on from their own start", () => {
  const movement = new Movement(volumes(60, 20, 40));
  movement.ask(50, 0);
  const left = new Map([...volumes(70, 30)]);
  assert.equal(movement.goesOn(left, 100), true);
  const next = movement.ask(60, 200);
  assert.deepEqual(Array.from(next), [
    ["media_player.0", 80],
    ["media_player.1", 40],
  ]);
  // It comes back: not in this movement.
  assert.equal(movement.goesOn(volumes(80, 40, 50), 300), true);
  assert.equal(movement.ask(70, 400).has("media_player.2"), false);
  assert.equal(movement.goesOn(volumes(90), 500), false);
});
