// The one timer that moves the ages of all cards on (contract 1.4 to 1.7, section 2): one timer for
// any number of cards, only while somebody listens and the page is visible, and an update at once
// when the page is shown again.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createMinuteTimer,
  MINUTE_MS,
  type MinuteEnvironment,
} from "../../../src/cards/base/minute.ts";

function fakeEnvironment() {
  let visible = true;
  let counter = 0;
  const timers = new Map<number, () => void>();
  const watchers = new Set<() => void>();
  const env: MinuteEnvironment & {
    hide(): void;
    show(): void;
    run(): void;
    started: number;
    watching(): number;
    timers(): number;
  } = {
    started: 0,
    setInterval(callback, ms) {
      assert.equal(ms, MINUTE_MS, "once a minute");
      counter += 1;
      env.started += 1;
      timers.set(counter, callback);
      return counter;
    },
    clearInterval(handle) {
      timers.delete(handle as number);
    },
    visible: () => visible,
    onVisibility(listener) {
      watchers.add(listener);
      return () => watchers.delete(listener);
    },
    hide() {
      visible = false;
      for (const w of Array.from(watchers)) w();
    },
    show() {
      visible = true;
      for (const w of Array.from(watchers)) w();
    },
    run() {
      for (const callback of Array.from(timers.values())) callback();
    },
    watching: () => watchers.size,
    timers: () => timers.size,
  };
  return env;
}

test("with no listener there is no timer and nothing is watched", () => {
  const env = fakeEnvironment();
  const timer = createMinuteTimer(env);
  assert.equal(timer.running, false);
  assert.equal(env.timers(), 0);
  assert.equal(env.watching(), 0);
});

test("a thousand listeners share one timer, and the last one to leave stops it", () => {
  const env = fakeEnvironment();
  const timer = createMinuteTimer(env);
  let ticks = 0;
  const stops = Array.from({ length: 1000 }, () => timer.subscribe(() => (ticks += 1)));
  assert.equal(env.timers(), 1);
  assert.equal(env.watching(), 1);
  env.run();
  assert.equal(ticks, 1000);
  for (const stop of stops.slice(1)) stop();
  assert.equal(env.timers(), 1, "one listener is left");
  stops[0]?.();
  stops[0]?.();
  assert.equal(env.timers(), 0, "no listener, no timer");
  assert.equal(env.watching(), 0, "and nothing is watched");
  assert.equal(timer.size, 0);
});

test("it is paused while the page is hidden and ticks at once when it is shown", () => {
  const env = fakeEnvironment();
  const timer = createMinuteTimer(env);
  let ticks = 0;
  timer.subscribe(() => (ticks += 1));
  env.hide();
  assert.equal(env.timers(), 0, "no timer while hidden");
  assert.equal(timer.running, false);
  env.show();
  assert.equal(ticks, 1, "updated at once");
  assert.equal(env.timers(), 1);
  env.show();
  assert.equal(ticks, 1, "a second show says nothing new");
});

test("a card that joins while the page is hidden gets no timer until it is shown", () => {
  const env = fakeEnvironment();
  env.hide();
  const timer = createMinuteTimer(env);
  let ticks = 0;
  timer.subscribe(() => (ticks += 1));
  assert.equal(env.timers(), 0);
  env.show();
  assert.equal(ticks, 1);
  assert.equal(env.timers(), 1);
});

test("a listener that throws does not stop the others", () => {
  const env = fakeEnvironment();
  const timer = createMinuteTimer(env);
  let ticks = 0;
  timer.subscribe(() => {
    throw new Error("broken card");
  });
  timer.subscribe(() => (ticks += 1));
  env.run();
  assert.equal(ticks, 1);
});

test("a listener that leaves during a tick is not called after it left", () => {
  const env = fakeEnvironment();
  const timer = createMinuteTimer(env);
  const calls: string[] = [];
  let stopSecond: () => void = () => undefined;
  timer.subscribe(() => {
    calls.push("first");
    stopSecond();
  });
  stopSecond = timer.subscribe(() => calls.push("second"));
  env.run();
  // The tick works on a copy of the list, so the second one still hears this minute, and not the next.
  env.run();
  assert.deepEqual(calls.filter((c) => c === "first").length, 2);
  assert.equal(calls.filter((c) => c === "second").length, 1);
});
