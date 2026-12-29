// The time of Home Assistant (docs/contracts/1.2-data-layer.md, section 4): the source reads it from
// the `Date` header of `GET /api/`, so a tablet with a wrong clock cannot hide or invent an age
// (threat T15). Everything the answer says is hostile input.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createManualClock } from "../../../demo/clock.ts";
import { createDefaultHouse } from "../../../demo/houses/default.ts";
import { parseDateHeader } from "../../../src/home/ha/server-time.ts";
import {
  PING_INTERVAL_MS,
  TIME_REFRESH_MS,
  TIME_TIMEOUT_MS,
} from "../../../src/home/ha/settings.ts";
import { createHaSource } from "../../../src/home/ha/source.ts";
import type { Clock } from "../../../src/home/types.ts";
import { createFakeHass } from "./support/fake-hass.ts";
import { createHaHarness, createTestPage, flush, NOW } from "./support/ha-harness.ts";

const DAY = 86_400_000;

test("the time of Home Assistant comes from the Date header and not from the clock of the tablet", async () => {
  const h = createHaHarness(createDefaultHouse(), null);
  h.fake.serverSkew = 3 * DAY;
  assert.equal(h.source.serverNow(), null, "not known before anything was asked");
  await h.settle();
  assert.equal(h.fake.fetches.length, 1, "asked once, after connecting");
  assert.equal(h.fake.fetches[0]?.path, "/api/");
  assert.equal(h.fake.fetches[0]?.init?.cache, "no-store", "a cached answer must not count");
  assert.equal(h.source.serverNow(), NOW + 3 * DAY);
  h.clock.advance(5_000);
  assert.equal(h.source.serverNow(), NOW + 3 * DAY + 5_000, "it moves with the clock");
  h.source.dispose();
});

test("a snapshot is published when the time becomes known, so that cards can draw their ages", async () => {
  const h = createHaHarness(createDefaultHouse(), null);
  const revisions: number[] = [];
  h.source.subscribe((home) => revisions.push(home.revision));
  await h.settle();
  assert.ok(h.source.serverNow() !== null);
  assert.ok(revisions.length >= 2, `revisions ${revisions.join(",")}`);
  h.source.dispose();
});

test("an answer that is not a time is not used: nothing is invented", async () => {
  const bad: (string | null)[] = [
    null,
    "",
    "yesterday",
    "Tue, 31 Feb 2026 09:12:00 GMT", // a day that does not exist
    "Mon, 29 Dec 2026 09:12:00 GMT", // the wrong weekday
    "Tue, 29 Dec 2026 09:12:00 +0100", // not GMT
    "Tue, 29 Dec 1999 09:12:00 GMT", // far before reason
    "Fri, 01 Jan 2100 00:00:00 GMT", // far after reason
    `Tue, 29 Dec 2026 09:12:00 GMT${" ".repeat(500)}`,
  ];
  for (const header of bad) {
    const h = createHaHarness(createDefaultHouse(), null);
    h.fake.dateHeader = () => header;
    await h.settle();
    assert.equal(h.source.serverNow(), null, `header ${JSON.stringify(header)}`);
    h.source.dispose();
  }
  assert.equal(parseDateHeader("Tue, 29 Dec 2026 09:12:00 GMT"), Date.UTC(2026, 11, 29, 9, 12, 0));
  assert.equal(parseDateHeader(42), null);
  // The range is checked here too, not only against the states.
  for (const at of [Date.UTC(1999, 11, 29), Date.UTC(2100, 0, 1), Date.UTC(2500, 0, 1)])
    assert.equal(parseDateHeader(new Date(at).toUTCString()), null);
});

test("a refused, broken or hanging answer leaves the time unknown, and the request is given up", async () => {
  const refused = createHaHarness(createDefaultHouse(), null);
  refused.fake.fetchAnswer = () => Promise.resolve({ ok: false, headers: { get: () => null } });
  await refused.settle();
  assert.equal(refused.source.serverNow(), null, "401 or 500");
  refused.source.dispose();

  const throwing = createHaHarness(createDefaultHouse(), null);
  throwing.fake.fetchAnswer = () =>
    Promise.resolve({
      ok: true,
      get headers(): never {
        throw new Error("hostile");
      },
    });
  await throwing.settle();
  assert.equal(throwing.source.serverNow(), null);
  throwing.source.dispose();

  const rejecting = createHaHarness(createDefaultHouse(), null);
  rejecting.fake.fetchAnswer = () => Promise.reject(new Error("offline"));
  await rejecting.settle();
  assert.equal(rejecting.source.serverNow(), null);
  rejecting.source.dispose();

  const hanging = createHaHarness(createDefaultHouse(), null);
  hanging.fake.fetchAnswer = () => new Promise(() => undefined);
  await hanging.settle();
  const signal = hanging.fake.fetches[0]?.init?.signal;
  assert.equal(signal?.aborted, false, "it waits first");
  hanging.clock.advance(TIME_TIMEOUT_MS);
  await flush();
  assert.equal(signal?.aborted, true, "then it is aborted");
  assert.equal(hanging.source.serverNow(), null);
  // A hanging request does not block the next one: it is asked again at the next tick.
  hanging.fake.fetchAnswer = null;
  hanging.clock.advance(PING_INTERVAL_MS - TIME_TIMEOUT_MS);
  await flush();
  assert.ok(hanging.source.serverNow() !== null, "known after the next try");
  hanging.source.dispose();
});

test("it asks again after every reconnect and about every hour while the page is visible", async () => {
  const h = createHaHarness(createDefaultHouse(), null);
  await h.settle();
  assert.equal(h.fake.fetches.length, 1);
  await h.dropConnection();
  await h.restoreConnection();
  await h.settle();
  assert.equal(h.fake.fetches.length, 2, "after the reconnect");
  h.clock.advance(TIME_REFRESH_MS - PING_INTERVAL_MS);
  await flush();
  assert.equal(h.fake.fetches.length, 2, "not yet");
  h.clock.advance(2 * PING_INTERVAL_MS);
  await flush();
  assert.equal(h.fake.fetches.length, 3, "after the hour");
  h.page.hide();
  h.clock.advance(3 * TIME_REFRESH_MS);
  await flush();
  assert.equal(h.fake.fetches.length, 3, "never while the page is hidden");
  h.page.show();
  await flush();
  assert.equal(h.fake.fetches.length, 4, "at once when it is visible again");
  h.source.dispose();
});

test("a jump of the tablet's own clock makes the time unknown until it is asked again", async () => {
  let jump = 0;
  const manual = createManualClock(NOW);
  const clock: Clock = {
    now: () => manual.now() + jump,
    monotonic: () => manual.now(),
    setTimeout: (callback, ms) => manual.setTimeout(callback, ms),
    clearTimeout: (handle) => manual.clearTimeout(handle),
  };
  const source = createHaSource(clock, createTestPage());
  // Home Assistant's time does not follow the tablet: it is the manual clock.
  const fake = createFakeHass(createDefaultHouse(), () => manual.now());
  fake.onChange = (hass) => source.update(hass);
  source.update(fake.hass());
  await flush();
  assert.equal(source.serverNow(), NOW);
  manual.advance(10_000);
  assert.equal(source.serverNow(), NOW + 10_000, "a quiet clock keeps the offset");
  jump = -2 * DAY;
  assert.equal(source.serverNow(), null, "the offset is not true after a jump");
  await flush();
  assert.equal(fake.fetches.length, 2, "and it is asked again at once");
  assert.equal(source.serverNow(), NOW + 10_000, "the new offset is true again");
  source.dispose();
});

test("a jump of the clock while the request is on its way is not used", async () => {
  let jump = 0;
  const manual = createManualClock(NOW);
  const clock: Clock = {
    now: () => manual.now() + jump,
    monotonic: () => manual.now(),
    setTimeout: (callback, ms) => manual.setTimeout(callback, ms),
    clearTimeout: (handle) => manual.clearTimeout(handle),
  };
  const source = createHaSource(clock, createTestPage());
  const fake = createFakeHass(createDefaultHouse(), () => manual.now());
  fake.fetchAnswer = () => {
    jump = DAY;
    return Promise.resolve({
      ok: true,
      headers: { get: () => new Date(manual.now()).toUTCString() },
    });
  };
  fake.onChange = (hass) => source.update(hass);
  source.update(fake.hass());
  await flush();
  assert.equal(source.serverNow(), null);
  source.dispose();
});

test("the offset is the header minus the middle of the request", async () => {
  const h = createHaHarness(createDefaultHouse(), null);
  h.fake.fetchAnswer = () => {
    // The answer is written at the middle of a request that takes 2 seconds.
    const middle = h.clock.now() + 1_000;
    h.clock.advance(2_000);
    return Promise.resolve({
      ok: true,
      headers: { get: () => new Date(middle).toUTCString() },
    });
  };
  await h.settle();
  assert.equal(h.source.serverNow(), h.clock.now());
  h.source.dispose();
});

test("an answer that comes after the time limit is not used", async () => {
  const h = createHaHarness(createDefaultHouse(), null);
  h.fake.fetchAnswer = () =>
    new Promise((resolve) =>
      h.clock.setTimeout(
        () =>
          resolve({
            ok: true,
            headers: { get: () => new Date(h.clock.now()).toUTCString() },
          }),
        TIME_TIMEOUT_MS + 1_000,
      ),
    );
  await h.settle();
  h.clock.advance(TIME_TIMEOUT_MS + 1_000);
  await flush();
  assert.equal(h.source.serverNow(), null);
  h.source.dispose();
});

test("a source without fetchWithAuth does not know the time", async () => {
  const h = createHaHarness(createDefaultHouse(), null);
  h.fake.onChange = (hass) => {
    const { fetchWithAuth: _ignored, ...rest } = hass;
    h.source.update(rest);
  };
  const { fetchWithAuth: _also, ...first } = h.fake.hass();
  h.source.update(first);
  await flush();
  assert.equal(h.source.serverNow(), null);
  h.source.dispose();
});

// F4: a proxy or a wrong server clock can give a `Date` header that is far off. Home Assistant cannot
// have changed anything in the future of its own clock, so the newest state is a floor for the header.

const MINUTE = 60_000;

/** A source whose states were changed at `NOW + stateSkew`, and whose header says `header()`. */
function crossCheckSetup(stateSkew: number, header: () => string) {
  const manual = createManualClock(NOW);
  const source = createHaSource(manual, createTestPage());
  const fake = createFakeHass(createDefaultHouse(), () => manual.now() + stateSkew);
  fake.dateHeader = header;
  fake.onChange = (hass) => source.update(hass);
  return { manual, source, fake };
}

test("a header that is earlier than the newest state is not accepted", async () => {
  const { manual, source, fake } = crossCheckSetup(
    3 * DAY,
    () => new Date(NOW).toUTCString(), // three days before every state
  );
  source.update(fake.hass());
  await flush();
  assert.equal(source.serverNow(), null, "the header cannot be right: states from its future");
  assert.equal(fake.fetches.length, 1);
  manual.advance(0);
  source.dispose();
});

test("a header that is weeks later than every state is not accepted, a quiet day is fine", async () => {
  for (const [days, known] of [
    [2, true],
    [30, false],
    [900, false],
  ] as const) {
    const { source, fake } = crossCheckSetup(0, () => new Date(NOW + days * DAY).toUTCString());
    source.update(fake.hass());
    await flush();
    assert.equal(source.serverNow() !== null, known, `${days} days`);
    source.dispose();
  }
});

test("a header that agrees with the states (a small margin is fine) is accepted", async () => {
  const { source, fake } = crossCheckSetup(0, () => new Date(NOW - 30_000).toUTCString());
  source.update(fake.hass());
  await flush();
  assert.equal(source.serverNow(), NOW - 30_000);
  source.dispose();
});

test("one entity with an absurd timestamp does not make a good header refused for ever", async () => {
  const { source, fake } = crossCheckSetup(0, () => new Date(NOW).toUTCString());
  const hass = fake.hass();
  const states = {
    ...(hass.states as Record<string, Record<string, unknown>>),
  };
  const [first] = Object.keys(states);
  states[first as string] = {
    ...states[first as string],
    last_changed: "2099-01-01T00:00:00Z",
  };
  source.update({ ...hass, states });
  await flush();
  assert.equal(source.serverNow(), NOW, "the newest moment alone is not believed");
  source.dispose();
});

test("timestamps that are not valid are left out of the cross-check", async () => {
  const { source, fake } = crossCheckSetup(0, () => new Date(NOW).toUTCString());
  const hass = fake.hass();
  const states = {
    ...(hass.states as Record<string, Record<string, unknown>>),
  };
  for (const id of Object.keys(states).slice(0, 3)) {
    states[id] = {
      ...states[id],
      last_changed: 4e15,
      last_updated: "not a time",
    };
  }
  source.update({ ...hass, states });
  await flush();
  assert.equal(source.serverNow(), NOW);
  source.dispose();
});

test("without a time it backs off, and asks again at once after a reconnect or a jump of the clock", async () => {
  const { manual, source, fake } = crossCheckSetup(3 * DAY, () => new Date(NOW).toUTCString());
  source.update(fake.hass());
  await flush();
  const count = () => fake.fetches.length;
  assert.equal(count(), 1);
  // Five minutes of ticks: far fewer than ten requests.
  for (let i = 0; i < 10; i += 1) {
    manual.advance(PING_INTERVAL_MS);
    await flush();
  }
  assert.ok(count() <= 4, `asked ${count()} times in 5 minutes`);
  // It never goes slower than about an hour.
  const before = count();
  for (let i = 0; i < 4 * 120; i += 1) {
    manual.advance(PING_INTERVAL_MS);
    await flush();
  }
  const perHour = (count() - before) / 4;
  assert.ok(perHour >= 1 && perHour <= 3, `about ${perHour} requests an hour`);
  // A reconnect asks at once, and the answer is good now.
  fake.dateHeader = () => new Date(manual.now() + 3 * DAY).toUTCString();
  fake.disconnect();
  await flush();
  fake.reconnect();
  fake.replaceStates();
  await flush();
  assert.notEqual(source.serverNow(), null, "known again after the reconnect");
  source.dispose();
});

test("the delay of a time that fails is reset by a reconnect", async () => {
  const { manual, source, fake } = crossCheckSetup(0, () =>
    new Date(NOW - 10 * MINUTE).toUTCString(),
  );
  source.update(fake.hass());
  await flush();
  for (let i = 0; i < 20; i += 1) {
    manual.advance(PING_INTERVAL_MS);
    await flush();
  }
  const before = fake.fetches.length;
  fake.disconnect();
  await flush();
  fake.reconnect();
  fake.replaceStates();
  await flush();
  assert.equal(fake.fetches.length, before + 1, "at once, not after the delay");
  source.dispose();
});
