// Data that is old because the device slept (threat T14, contract 1.2, section 1). Freshness is
// judged by a timer and by a visibility event, and a browser runs a late timer only when it gets
// to it. Until then the source itself must judge the age: in `call` and in `freshness()`. The last
// three tests plant nothing: they pin down what proves the connection (an answer, new states after
// a reconnect) and that a clock set back never counts as fresh.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createManualClock } from "../../../demo/clock.ts";
import { createDefaultHouse } from "../../../demo/houses/default.ts";
import { createDeliberateIntent } from "../../../src/home/deliberate-intent.ts";
import { HomeSourceError } from "../../../src/home/errors.ts";
import { PING_INTERVAL_MS, PROOF_MAX_AGE_MS } from "../../../src/home/ha/settings.ts";
import { createHaSource } from "../../../src/home/ha/source.ts";
import type { Clock, HomeSnapshot } from "../../../src/home/types.ts";
import { createFakeHass } from "./support/fake-hass.ts";
import {
  createHaHarness,
  createTestPage,
  flush,
  type HaHarness,
  NOW,
} from "./support/ha-harness.ts";

const HOUR = 3_600_000;
const LOCK = "lock.front_door";
const UNLOCK = { entityId: LOCK, service: "unlock" } as const;

async function live(): Promise<HaHarness & { last(): HomeSnapshot }> {
  const harness = createHaHarness(createDefaultHouse(), null);
  const seen: HomeSnapshot[] = [];
  harness.source.subscribe((home) => seen.push(home));
  await harness.settle();
  return Object.assign(harness, { last: () => seen[seen.length - 1] as HomeSnapshot });
}

async function codeOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    assert.ok(error instanceof HomeSourceError, `a HomeSourceError, not ${String(error)}`);
    return error.code;
  }
  return "sent";
}

const pings = (h: HaHarness) => h.fake.messages.filter((m) => m.type === "ping").length;

// ---------------------------------------------------------------------------
// L7 gap: the device slept and no timer and no visibility event has run yet

test("a confirmed unlock after a sleep is refused before any late timer runs", async () => {
  const h = await live();
  h.fake.pingAnswer = () => new Promise(() => undefined);
  const before = h.fake.calls.length;
  h.clock.sleep(8 * HOUR);
  const intent = createDeliberateIntent(UNLOCK, h.clock.now());
  assert.equal(await codeOf(h.source.call({ ...UNLOCK, deliberate: intent })), "not_connected");
  assert.equal(h.fake.calls.length - before, 0, "nothing was sent on data of eight hours ago");
  await flush();
  assert.equal(h.last().freshness, "stale", "the stale state is published too");
  h.source.dispose();
});

test("the age limit in call: at the limit it is fine, one millisecond over it is not", async () => {
  for (const [ms, want] of [
    [PROOF_MAX_AGE_MS, "sent"],
    [PROOF_MAX_AGE_MS + 1, "not_connected"],
  ] as const) {
    const h = await live();
    h.clock.sleep(ms);
    const intent = createDeliberateIntent(UNLOCK, h.clock.now());
    assert.equal(await codeOf(h.source.call({ ...UNLOCK, deliberate: intent })), want, `${ms} ms`);
    h.source.dispose();
  }
});

test("freshness() judges the age at that moment and publishes what it found", async () => {
  const h = await live();
  assert.equal(h.source.freshness(), "live");
  h.clock.sleep(PROOF_MAX_AGE_MS);
  assert.equal(h.source.freshness(), "live", "exactly at the limit");
  h.clock.sleep(1);
  assert.equal(h.source.freshness(), "stale", "one millisecond over it, before any timer ran");
  await flush();
  assert.equal(h.last().freshness, "stale");
  h.source.dispose();
});

test("freshness() says loading before the first data, and stale while the connection is down", async () => {
  const h = createHaHarness(createDefaultHouse(), null);
  assert.equal(h.source.freshness(), "loading");
  await h.settle();
  assert.equal(h.source.freshness(), "live");
  await h.dropConnection();
  assert.equal(h.source.freshness(), "stale");
  h.source.dispose();
});

test("a lamp is not held back by the age check, and a healthy source goes live again", async () => {
  const h = await live();
  h.clock.sleep(8 * HOUR);
  assert.equal(
    await codeOf(h.source.call({ entityId: "light.living_room_ceiling", service: "turn_on" })),
    "sent",
  );
  h.clock.advance(0);
  await flush();
  h.clock.advance(PING_INTERVAL_MS);
  await flush();
  assert.equal(h.last().freshness, "live", "the next tick checks, and the fake answers");
  h.source.dispose();
});

// ---------------------------------------------------------------------------
// What proves the connection

test("an answered check is proof: the page stays live for as long as it is answered", async () => {
  const h = await live();
  for (let i = 0; i < 4; i += 1) {
    h.clock.advance(PING_INTERVAL_MS);
    await flush();
  }
  assert.ok(pings(h) >= 3, "the checks went out");
  // Only the answers keep the proof young: four intervals are longer than the limit.
  assert.equal(h.source.freshness(), "live");
  const intent = createDeliberateIntent(UNLOCK, h.clock.now());
  assert.equal(await codeOf(h.source.call({ ...UNLOCK, deliberate: intent })), "sent");
  h.source.dispose();
});

test("new states after a reconnect are proof: a lock can be confirmed after them", async () => {
  const h = await live();
  h.fake.pingAnswer = () => new Promise(() => undefined);
  h.clock.sleep(PROOF_MAX_AGE_MS - 1_000);
  await h.dropConnection();
  h.clock.sleep(2_000);
  await h.restoreConnection();
  h.fake.replaceStates();
  await flush();
  assert.equal(h.last().freshness, "live");
  // Without the new proof this would be a gap of more than the limit since the first data.
  assert.equal(h.source.freshness(), "live");
  const intent = createDeliberateIntent(UNLOCK, h.clock.now());
  assert.equal(await codeOf(h.source.call({ ...UNLOCK, deliberate: intent })), "sent");
  h.source.dispose();
});

test("a clock that is set back is never fresh", async () => {
  let offset = 0;
  const manual = createManualClock(NOW);
  const clock: Clock = {
    now: () => manual.now() + offset,
    setTimeout: (callback, ms) => manual.setTimeout(callback, ms),
    clearTimeout: (handle) => manual.clearTimeout(handle),
  };
  const page = createTestPage();
  const source = createHaSource(clock, page);
  const fake = createFakeHass(createDefaultHouse(), () => clock.now());
  fake.onChange = (hass) => source.update(hass);
  source.update(fake.hass());
  await flush();
  assert.equal(source.freshness(), "live");
  offset = -HOUR;
  assert.equal(source.freshness(), "stale", "the age is negative, so the proof says nothing");
  source.dispose();
});
