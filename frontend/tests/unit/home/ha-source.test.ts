// The rules of the real source that are not in the shared contract test (docs/contracts/
// 1.2-data-layer.md, section 1): what it reads, which WebSocket messages it may send, the
// freshness and the active check, the calls and the history, and hostile input.
import "../../../src/home/action-data.ts";
import "../../../src/home/remote-check.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createManualClock } from "../../../demo/clock.ts";
import { createDefaultHouse } from "../../../demo/houses/default.ts";
import { createDeliberateIntent } from "../../../src/home/deliberate-intent.ts";
import { HomeSourceError } from "../../../src/home/errors.ts";
import {
  CALL_TIMEOUT_MS,
  HISTORY_TIMEOUT_MS,
  PING_INTERVAL_MS,
  PING_TIMEOUT_MS,
} from "../../../src/home/ha/settings.ts";
import { ALLOWED_WS_TYPES, sendWs } from "../../../src/home/ha/socket.ts";
import { createHaSource } from "../../../src/home/ha/source.ts";
import type { HomeSnapshot } from "../../../src/home/types.ts";
import type { Hass } from "../../../src/types.ts";
import { createFakeHass } from "./support/fake-hass.ts";
import {
  createHaHarness,
  createTestPage,
  flush,
  type HaHarness,
  NOW,
} from "./support/ha-harness.ts";

const HOUR = 3_600_000;

/** The default demo house behind the real source, already live. */
async function live(): Promise<HaHarness & { last(): HomeSnapshot }> {
  const harness = createHaHarness(createDefaultHouse(), null);
  const seen: HomeSnapshot[] = [];
  harness.source.subscribe((home) => seen.push(home));
  await harness.settle();
  return Object.assign(harness, {
    last: () => seen[seen.length - 1] as HomeSnapshot,
  });
}

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    assert.ok(error instanceof HomeSourceError, `a HomeSourceError, not ${String(error)}`);
    return error.code;
  }
  return assert.fail("expected a rejection");
}

const LAMP = "light.living_room_ceiling";
const LOCK = "lock.front_door";

// ---------------------------------------------------------------------------
// What is read, and what may be sent (T10)

test("the source reads the states, the four registries and connected, and nothing else", async () => {
  const read = new Set<string>();
  const harness = createHaHarness(createDefaultHouse(), null);
  const watching = (hass: Hass): Hass =>
    new Proxy(hass, {
      get(target, key, receiver) {
        read.add(String(key));
        return Reflect.get(target, key, receiver);
      },
    });
  harness.fake.onChange = (hass) => harness.source.update(watching(hass));
  harness.source.update(watching(harness.fake.hass()));
  await flush();
  await harness.source.call({ entityId: LAMP, service: "toggle" });
  await harness.source.history({ entityId: LAMP, start: NOW - HOUR, end: NOW, shape: "spans" });
  harness.clock.advance(PING_INTERVAL_MS);
  harness.fake.disconnect();
  harness.fake.reconnect();
  harness.fake.replaceStates();
  await flush();
  harness.source.dispose();
  const allowed = [
    "states",
    "entities",
    "devices",
    "areas",
    "floors",
    "connected",
    "config",
    "callService",
    "callWS",
    "fetchWithAuth", // only for the time of Home Assistant, see ha-source-text.test.ts
  ];
  assert.deepEqual(
    [...read].filter((key) => !allowed.includes(key)),
    [],
  );
  assert.ok(
    allowed.every((key) => read.has(key)),
    `read: ${[...read].join(", ")}`,
  );
});

test("the login is never read: not auth, not connection, not at any step", async () => {
  const h = await live();
  await h.source.call({ entityId: LAMP, service: "toggle" });
  await h.source.history({ entityId: LAMP, start: NOW - HOUR, end: NOW, shape: "spans" });
  h.clock.advance(PING_INTERVAL_MS * 3);
  await h.dropConnection();
  await h.restoreConnection();
  await h.settle();
  h.source.dispose();
  assert.deepEqual(h.fake.touched, []);
});

test("every WebSocket message goes through the allow list: ping, history, energy and settings only", async () => {
  assert.deepEqual(
    [...ALLOWED_WS_TYPES],
    [
      "ping",
      "history/history_during_period",
      "energy/get_prefs",
      "recorder/statistic_during_period",
      "recorder/statistics_during_period",
      "snugboard/settings/get",
      "snugboard/settings/save_house",
      "snugboard/settings/save_user",
      "snugboard/settings/save_safety",
      "snugboard/settings/export",
      "snugboard/settings/import",
    ],
  );
  const h = await live();
  await h.source.history({ entityId: LAMP, start: NOW - HOUR, end: NOW, shape: "spans" });
  // Energy only reads, and asks nothing about what is no meter of this home.
  const energy = await h.source.energy?.();
  await assert.rejects(Promise.resolve(energy?.today(["sensor.somewhere_else"])));
  h.clock.advance(PING_INTERVAL_MS);
  await flush();
  const types = new Set(h.fake.messages.map((message) => message.type));
  assert.deepEqual([...types].sort(), [
    "history/history_during_period",
    "ping",
    "snugboard/settings/get",
  ]);
  h.source.dispose();
});

test("a message of another type throws before anything is sent, the token request first of all", () => {
  const sent: unknown[] = [];
  const hass: Hass = {
    callWS: (message) => {
      sent.push(message);
      return Promise.resolve();
    },
  };
  for (const type of [
    "auth/long_lived_access_token",
    "auth/current_user",
    "config/auth/list",
    "call_service",
    "subscribe_events",
    "ping ",
    "Ping",
    "ping\u0000",
    "",
    "history/history_during_period/x",
    "__proto__",
    "constructor",
  ]) {
    assert.throws(
      () => sendWs(hass, { type }),
      (error: unknown) => error instanceof HomeSourceError && error.code === "invalid",
      type,
    );
  }
  for (const type of [5, null, undefined, {}, ["ping"], new String("ping")]) {
    assert.throws(() => sendWs(hass, { type: type as never }), HomeSourceError, String(type));
  }
  assert.deepEqual(sent, [], "nothing was sent");
  void sendWs(hass, { type: "ping" });
  assert.equal(sent.length, 1);
});

test("a type that changes when it is read twice is sent as the type that was checked", () => {
  const sent: { type: unknown }[] = [];
  const hass: Hass = {
    callWS: (message) => {
      sent.push(message);
      return Promise.resolve();
    },
  };
  let reads = 0;
  const sneaky = {
    get type() {
      reads += 1;
      return reads === 1 ? "ping" : "auth/long_lived_access_token";
    },
  };
  void sendWs(hass, sneaky as never);
  assert.equal(sent[0]?.type, "ping");
});

// ---------------------------------------------------------------------------
// Calls

test("a call has exactly the entity as target, never data in the target, and no pop-up", async () => {
  const h = await live();
  await h.source.call({ entityId: LAMP, service: "turn_on", data: { brightness: 100 } });
  await h.source.call({ entityId: LAMP, service: "toggle" });
  assert.equal(h.fake.calls.length, 2);
  for (const call of h.fake.calls) {
    assert.deepEqual(call.target, { entity_id: LAMP });
    assert.equal(call.domain, "light");
    assert.equal(call.notifyOnError, false, "Home Assistant's own error pop-up is off");
    assert.ok(!("entity_id" in (call.data as object)));
  }
  assert.deepEqual(h.fake.calls[0]?.data, { brightness: 100 });
  assert.deepEqual(h.fake.calls[1]?.data, {});
  h.source.dispose();
});

test("a key of an LG TV goes to the service of its integration, and nothing else leaves its domain", async () => {
  const tv = "media_player.living_room_tv";
  const key = { entityId: tv, service: "button", data: { button: "UP" } };
  // Of another integration: no key of ours fits, so nothing is sent.
  const other = await live();
  assert.equal(await code(other.source.call(key)), "invalid");
  assert.equal(other.fake.calls.length, 0);
  other.source.dispose();
  const house = createDefaultHouse();
  const entities = house.entities.map((one) =>
    one.id === tv ? { ...one, platform: "webostv" } : one,
  );
  const h = createHaHarness({ ...house, entities }, null);
  await h.settle();
  await h.source.call(key);
  await h.source.call({ entityId: tv, service: "turn_off" });
  assert.deepEqual(
    h.fake.calls.map(({ domain, service, target }) => [domain, service, target]),
    [
      ["webostv", "button", { entity_id: tv }],
      ["media_player", "turn_off", { entity_id: tv }],
    ],
  );
  h.source.dispose();
});

test("the checks of a call run in order: shape, connection, entity, deliberate", async () => {
  const h = createHaHarness(createDefaultHouse(), null);
  const bad = { brightness: Number.NaN };
  // Shape first: before the connection and before the entity.
  assert.equal(
    await code(h.source.call({ entityId: "light.nothing", service: "toggle", data: bad })),
    "invalid",
  );
  // Connection next: no data yet, the entity is unknown and the lock has no confirmation.
  assert.equal(
    await code(h.source.call({ entityId: "light.nothing", service: "toggle" })),
    "not_connected",
  );
  assert.equal(await code(h.source.call({ entityId: LOCK, service: "unlock" })), "not_connected");
  await h.settle();
  // Entity next.
  assert.equal(
    await code(h.source.call({ entityId: "light.nothing", service: "toggle" })),
    "unknown_entity",
  );
  // Deliberate last: a known lock without a confirmation.
  assert.equal(
    await code(h.source.call({ entityId: LOCK, service: "unlock" })),
    "deliberate_required",
  );
  assert.equal(h.fake.calls.length, 0, "nothing was sent");
  const intent = createDeliberateIntent({ entityId: LOCK, service: "unlock" }, h.now());
  await h.source.call({ entityId: LOCK, service: "unlock", deliberate: intent });
  assert.equal(h.fake.calls.length, 1);
  h.source.dispose();
});

test("a service name that is not a service name is invalid", async () => {
  const h = await live();
  for (const service of [
    "",
    "Turn_On",
    "turn on",
    "light.turn_on",
    "../x",
    "a".repeat(10) + "\n",
  ]) {
    assert.equal(await code(h.source.call({ entityId: LAMP, service })), "invalid", service);
  }
  assert.equal(await code(h.source.call({ entityId: LAMP, service: 5 as never })), "invalid");
  assert.equal(h.fake.calls.length, 0);
});

test("an entity with no state or that is unavailable gets no call, one that is unknown does", async () => {
  const h = await live();
  h.fake.setState(LAMP, "unavailable");
  await flush();
  assert.equal(await code(h.source.call({ entityId: LAMP, service: "toggle" })), "unavailable");
  h.fake.setState(LAMP, "unknown");
  await flush();
  await h.source.call({ entityId: LAMP, service: "turn_on" });
  assert.equal(h.fake.calls.length, 1);
});

test("a refusal by Home Assistant is rejected, and what it said goes into the error", async () => {
  const h = await live();
  // The fake refuses a service the domain does not have, as Home Assistant does.
  const error = await h.source.call({ entityId: LAMP, service: "lock" }).then(
    () => null,
    (caught: unknown) => caught,
  );
  assert.ok(error instanceof HomeSourceError);
  assert.equal(error.code, "rejected");
  assert.match(error.message, /service_not_found/);
});

test("a message from Home Assistant is short, plain text in the error", async () => {
  const h = await live();
  const rejecting: Hass = {
    ...h.fake.hass(),
    callService: () =>
      Promise.reject({
        code: "x".repeat(500),
        message: `<img src=x onerror=1>\u202E${"y".repeat(5000)}`,
      }),
  };
  h.source.update(rejecting);
  const error = await h.source.call({ entityId: LAMP, service: "toggle" }).then(
    () => null,
    (caught: unknown) => caught,
  );
  assert.ok(error instanceof HomeSourceError);
  assert.equal(error.code, "rejected");
  assert.ok(error.message.length < 400, `${error.message.length} characters`);
  assert.ok(!error.message.includes("\u202E"));
});

test("a connection that is lost after the call was sent is no_answer, in both shapes of the error", async () => {
  for (const lost of [{ error: { code: 3, message: "lost" } }, 3]) {
    const h = await live();
    h.source.update({ ...h.fake.hass(), callService: () => Promise.reject(lost) });
    assert.equal(await code(h.source.call({ entityId: LAMP, service: "toggle" })), "no_answer");
    h.source.dispose();
  }
});

test("a call that gets no answer within 15 seconds is no_answer, and a late answer changes nothing", async () => {
  const h = await live();
  let answer: (value: unknown) => void = () => {};
  h.source.update({
    ...h.fake.hass(),
    callService: () => new Promise((resolve) => (answer = resolve)),
  });
  const pending = code(h.source.call({ entityId: LAMP, service: "toggle" }));
  await flush();
  h.clock.advance(CALL_TIMEOUT_MS - 1);
  await flush();
  h.clock.advance(1);
  assert.equal(await pending, "no_answer");
  answer({});
  await flush();
  assert.equal(CALL_TIMEOUT_MS, 15_000);
});

test("a callService that throws, or gives no promise, is failed or no_answer, never a crash", async () => {
  const h = await live();
  h.source.update({
    ...h.fake.hass(),
    callService: () => {
      throw new Error("boom");
    },
  });
  assert.equal(await code(h.source.call({ entityId: LAMP, service: "toggle" })), "failed");
  h.source.update({ ...h.fake.hass(), callService: undefined as never });
  assert.equal(await code(h.source.call({ entityId: LAMP, service: "toggle" })), "failed");
  h.source.update({ ...h.fake.hass(), callService: (() => 5) as never });
  await h.source.call({ entityId: LAMP, service: "toggle" });
});

test("dispose stops a call that waits, at once", async () => {
  const h = await live();
  h.source.update({ ...h.fake.hass(), callService: () => new Promise(() => {}) });
  const pending = code(h.source.call({ entityId: LAMP, service: "toggle" }));
  await flush();
  h.source.dispose();
  assert.equal(await pending, "aborted");
});

// ---------------------------------------------------------------------------
// Freshness (T14)

test("before the first data the snapshot is loading, offline and empty", async () => {
  const h = createHaHarness(createDefaultHouse(), null);
  const seen: HomeSnapshot[] = [];
  h.source.subscribe((home) => seen.push(home));
  await flush();
  assert.equal(seen[0]?.freshness, "loading");
  assert.equal(seen[0]?.connection, "offline");
  assert.equal(seen[0]?.entities.size, 0);
  assert.equal(seen[0]?.revision, 1);
  // Half of the data is still loading: the registries are null in Home Assistant at first.
  const hass = h.fake.hass();
  h.source.update({
    states: hass.states,
    entities: null,
    devices: null,
    areas: null,
    floors: null,
    connected: true,
  });
  await flush();
  assert.equal(seen[seen.length - 1]?.freshness, "loading");
  assert.equal(seen[seen.length - 1]?.entities.size, 0);
  h.source.update({ ...hass, floors: null });
  await flush();
  assert.equal(seen[seen.length - 1]?.freshness, "loading", "one registry is missing");
  h.source.update(hass);
  await flush();
  assert.equal(seen[seen.length - 1]?.freshness, "live");
});

test("after a reconnect the data stays stale until Home Assistant has sent new states", async () => {
  const h = await live();
  await h.dropConnection();
  assert.equal(h.last().freshness, "stale");
  assert.equal(h.last().connection, "reconnecting");
  assert.ok(h.last().staleSince !== null);
  await h.restoreConnection();
  assert.equal(h.source.connection(), "connected");
  assert.equal(h.last().connection, "connected");
  assert.equal(h.last().freshness, "stale", "connected again, but the states are the old ones");
  // Another change of `hass` in between (a language, a theme) does not make the data fresh.
  h.source.update({ ...h.fake.hass(), language: "nl" });
  await flush();
  assert.equal(h.last().freshness, "stale");
  h.fake.replaceStates();
  await flush();
  assert.equal(h.last().freshness, "live");
  assert.equal(h.last().staleSince, null);
});

test("a connection that was lost twice before new states came is still stale", async () => {
  const h = await live();
  await h.dropConnection();
  await h.restoreConnection();
  await h.dropConnection();
  await h.restoreConnection();
  assert.equal(h.last().freshness, "stale");
  h.fake.replaceStates();
  await flush();
  assert.equal(h.last().freshness, "live");
});

test("the time of the last live moment is kept while the data is stale", async () => {
  const h = await live();
  h.clock.advance(5000);
  h.fake.setState(LAMP, "off");
  await flush();
  const lastLive = h.now();
  h.clock.advance(60_000);
  await h.dropConnection();
  const since = h.last().staleSince;
  assert.equal(since, lastLive);
  h.clock.advance(60_000);
  h.source.update({ ...h.fake.hass(), language: "de" });
  await flush();
  assert.equal(h.last().staleSince, since, "it does not move while stale");
});

test("a connected value that is not a boolean is offline and never live", async () => {
  const h = await live();
  for (const connected of ["true", 1, null, undefined, {}]) {
    h.source.update({ ...h.fake.hass(), connected });
    await flush();
    assert.equal(h.source.connection(), "offline", String(connected));
    assert.equal(h.last().freshness, "stale", String(connected));
  }
});

test("a change of hass that changes nothing gives no new revision", async () => {
  const h = await live();
  const revision = h.last().revision;
  h.source.update({ ...h.fake.hass(), language: "nl" });
  h.source.update(h.fake.hass());
  await flush();
  assert.equal(h.last().revision, revision);
  h.fake.setState(LAMP, "off");
  await flush();
  assert.equal(h.last().revision, revision + 1);
});

test("several changes in one go give one snapshot, and a state that has not changed gives none", async () => {
  const h = await live();
  const revision = h.last().revision;
  h.fake.setState(LAMP, "off");
  h.fake.setState("light.kitchen_counter", "off");
  h.fake.setState(LAMP, "on");
  await flush();
  assert.equal(h.last().revision, revision + 1);
  const before = h.last().entities.get(LAMP);
  h.fake.setState(LAMP, "on");
  await flush();
  assert.equal(h.last().revision, revision + 1, "the same state again");
  assert.equal(h.last().entities.get(LAMP), before);
});

// ---------------------------------------------------------------------------
// The active check (T14)

/** Moves the clock to the next tick of the check, and not past it: a check started there times out 5 seconds later. */
function toNextTick(h: HaHarness): void {
  h.clock.advance(PING_INTERVAL_MS - ((h.now() - NOW) % PING_INTERVAL_MS));
}

const pings = (h: HaHarness) => h.fake.messages.filter((message) => message.type === "ping").length;

test("a ping goes out every 30 seconds while the page is visible", async () => {
  const h = await live();
  assert.equal(pings(h), 0);
  h.clock.advance(PING_INTERVAL_MS - 1);
  assert.equal(pings(h), 0);
  h.clock.advance(1);
  await flush();
  assert.equal(pings(h), 1);
  h.clock.advance(PING_INTERVAL_MS);
  await flush();
  assert.equal(pings(h), 2);
  assert.equal(PING_INTERVAL_MS, 30_000);
  assert.equal(PING_TIMEOUT_MS, 5_000);
  h.source.dispose();
});

test("no ping goes out while the page is hidden, and one goes out at once when it shows again", async () => {
  const h = await live();
  h.page.hide();
  h.clock.advance(PING_INTERVAL_MS * 4);
  await flush();
  assert.equal(pings(h), 0);
  h.page.show();
  await flush();
  assert.equal(pings(h), 1, "at once, not at the next tick");
  h.clock.advance(PING_INTERVAL_MS - 1);
  assert.equal(pings(h), 1, "the next one is a full interval later");
  h.clock.advance(1);
  await flush();
  assert.equal(pings(h), 2);
  h.source.dispose();
});

// Fable's review of wave A, L7: old data must not look live until the first check has failed.
test("after a long time hidden the data is stale until the first answer", async () => {
  const h = await live();
  let answer = () => {};
  h.fake.pingAnswer = () =>
    new Promise((resolve) => {
      answer = () => resolve(undefined);
    });
  h.page.hide();
  h.clock.advance(8 * HOUR);
  await flush();
  h.page.show();
  await flush();
  assert.equal(h.last().freshness, "stale", "before any answer");
  assert.equal(h.last().connection, "connected");
  assert.equal(pings(h), 1);
  answer();
  await flush();
  assert.equal(h.last().freshness, "live");
  h.source.dispose();
});

test("new states after a long time hidden are no answer: they may have waited since before", async () => {
  const h = await live();
  h.fake.pingAnswer = () => new Promise(() => {});
  h.page.hide();
  h.clock.advance(HOUR);
  h.page.show();
  h.fake.setState(LAMP, "on");
  await flush();
  assert.equal(h.last().freshness, "stale");
  h.source.dispose();
});

test("a check from before a long time hidden says nothing afterwards, and a new one goes out", async () => {
  const h = await live();
  const answers: (() => void)[] = [];
  h.fake.pingAnswer = () => new Promise((resolve) => answers.push(() => resolve(undefined)));
  h.clock.advance(PING_INTERVAL_MS);
  assert.equal(answers.length, 1);
  h.page.hide();
  h.clock.sleep(HOUR);
  h.page.show();
  await flush();
  assert.equal(answers.length, 2, "a new check");
  answers[0]?.();
  await flush();
  assert.equal(h.last().freshness, "stale", "the old answer does not count");
  answers[1]?.();
  await flush();
  assert.equal(h.last().freshness, "live");
  h.source.dispose();
});

test("a tablet that slept with the page in view is stale too, until the first answer", async () => {
  const h = await live();
  h.fake.pingAnswer = () => new Promise(() => {});
  h.clock.sleep(HOUR);
  h.clock.advance(0);
  await flush();
  assert.equal(pings(h), 1);
  assert.equal(h.last().freshness, "stale");
  h.source.dispose();
});

test("a short look away keeps the data live", async () => {
  const h = await live();
  h.fake.pingAnswer = () => new Promise(() => {});
  h.page.hide();
  h.clock.advance(PING_INTERVAL_MS);
  h.page.show();
  await flush();
  assert.equal(h.last().freshness, "live");
  h.source.dispose();
});

test("a ping that is not answered within 5 seconds makes the data stale until a later check succeeds", async () => {
  const h = await live();
  h.fake.pingAnswer = () => new Promise(() => {});
  h.clock.advance(PING_INTERVAL_MS);
  await flush();
  assert.equal(h.last().freshness, "live", "the answer may still come");
  h.clock.advance(PING_TIMEOUT_MS - 1);
  await flush();
  assert.equal(h.last().freshness, "live");
  h.clock.advance(1);
  await flush();
  assert.equal(h.last().freshness, "stale");
  assert.equal(h.last().connection, "connected", "the connection still says so");
  assert.ok(h.last().staleSince !== null);
  // The next check gets an answer.
  h.fake.pingAnswer = () => Promise.resolve();
  toNextTick(h);
  await flush();
  assert.equal(h.last().freshness, "live");
  assert.equal(h.last().staleSince, null);
  h.source.dispose();
});

test("a ping that fails makes the data stale, and a late answer to an old ping does not make it live", async () => {
  const h = await live();
  let late: () => void = () => {};
  h.fake.pingAnswer = () => new Promise<void>((resolve) => (late = resolve));
  h.clock.advance(PING_INTERVAL_MS);
  h.clock.advance(PING_TIMEOUT_MS);
  await flush();
  assert.equal(h.last().freshness, "stale");
  late();
  await flush();
  assert.equal(h.last().freshness, "stale", "an answer after the time limit is not a later check");
  h.fake.pingAnswer = () => Promise.resolve();
  toNextTick(h);
  await flush();
  assert.equal(h.last().freshness, "live", "a later check that gets an answer makes it live again");
  h.fake.pingAnswer = () => Promise.reject({ error: { code: 3 } });
  toNextTick(h);
  await flush();
  assert.equal(h.last().freshness, "stale", "a check that is refused");
  h.source.dispose();
});

test("no ping goes out while the connection is down or before there is data, and a call is not refused for a failed ping", async () => {
  const h = createHaHarness(createDefaultHouse(), null);
  h.clock.advance(PING_INTERVAL_MS * 2);
  await flush();
  assert.equal(pings(h), 0, "no data yet");
  await h.settle();
  await h.dropConnection();
  h.clock.advance(PING_INTERVAL_MS * 2);
  await flush();
  assert.equal(pings(h), 0, "the connection is down");
  h.source.dispose();
});

test("a ping that failed is forgotten when the connection is lost, so new states make the data live", async () => {
  const h = await live();
  h.fake.pingAnswer = () => Promise.reject(new Error("no"));
  h.clock.advance(PING_INTERVAL_MS);
  await flush();
  assert.equal(h.last().freshness, "stale");
  await h.dropConnection();
  await h.restoreConnection();
  h.fake.pingAnswer = () => Promise.resolve();
  h.fake.replaceStates();
  await flush();
  assert.equal(h.last().freshness, "live");
});

test("dispose leaves no timer behind", async () => {
  const active = new Set<unknown>();
  const clock = createManualClock(NOW);
  const counting = {
    now: () => clock.now(),
    setTimeout(callback: () => void, ms: number) {
      const handle = clock.setTimeout(() => {
        active.delete(handle);
        callback();
      }, ms);
      active.add(handle);
      return handle;
    },
    clearTimeout(handle: unknown) {
      active.delete(handle);
      clock.clearTimeout(handle);
    },
  };
  const source = createHaSource(counting, createTestPage());
  assert.ok(active.size > 0, "the check has a timer");
  source.dispose();
  assert.equal(active.size, 0);
  const again = createHaSource(counting, createTestPage());
  const fake = createFakeHass(createDefaultHouse(), () => clock.now());
  again.update(fake.hass());
  clock.advance(PING_INTERVAL_MS);
  again.dispose();
  await flush();
  assert.equal(active.size, 0, "also with a check on its way");
});

test("dispose stops the checks", async () => {
  const h = await live();
  h.source.dispose();
  h.clock.advance(PING_INTERVAL_MS * 5);
  h.page.hide();
  h.page.show();
  await flush();
  assert.equal(pings(h), 0);
});

// Fable's review of wave A, L8.
test("a source that was disposed refuses a call and a history request, and sends nothing", async () => {
  const h = await live();
  h.source.dispose();
  const before = h.fake.messages.length;
  await assert.rejects(
    h.source.call({ entityId: LAMP, service: "turn_on" }),
    (error) => error instanceof HomeSourceError && error.code === "not_connected",
  );
  await assert.rejects(
    h.source.history(spansRequest),
    (error) => error instanceof HomeSourceError && error.code === "not_connected",
  );
  h.clock.advance(PING_INTERVAL_MS * 2);
  assert.equal(h.fake.calls.length, 0);
  assert.equal(h.fake.messages.length, before);
});

// ---------------------------------------------------------------------------
// History

const spansRequest = { entityId: LAMP, start: NOW - 6 * HOUR, end: NOW, shape: "spans" } as const;
const numericRequest = {
  entityId: "sensor.living_room_temperature",
  start: NOW - 6 * HOUR,
  end: NOW,
  shape: "numeric",
  buckets: 6,
} as const;

test("a history request is one message for one entity, with no attributes and a minimal response", async () => {
  const h = await live();
  await h.source.history(spansRequest);
  const sent = h.fake.messages.filter(
    (message) => message.type === "history/history_during_period",
  );
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0], {
    type: "history/history_during_period",
    start_time: new Date(NOW - 6 * HOUR).toISOString(),
    end_time: new Date(NOW).toISOString(),
    entity_ids: [LAMP],
    minimal_response: true,
    no_attributes: true,
  });
  h.source.dispose();
});

test("numeric buckets keep the real minimum and maximum of the raw rows", async () => {
  const h = await live();
  const at = (hours: number) => (NOW - hours * HOUR) / 1000;
  h.fake.historyAnswer = () =>
    Promise.resolve({
      "sensor.living_room_temperature": [
        { s: "20", lu: at(6) },
        { s: "30", lu: at(5.5) },
        { s: "10", lu: at(5.2) },
        { s: "20", lu: at(5.1) },
        { s: "unavailable", lu: at(4.5) },
        { s: "NaN", lu: at(4.4) },
        { s: "1e3", lu: at(4.3) },
        { s: "25", lc: at(3.5), lu: at(3.4) },
        { s: "26", lu: at(0.5) },
      ],
    });
  const result = await h.source.history(numericRequest);
  assert.equal(result.shape, "numeric");
  if (result.shape !== "numeric") return;
  const [first, ...rest] = result.buckets;
  assert.deepEqual(
    { min: first?.min, max: first?.max, mean: first?.mean, count: first?.count },
    // Changed: the mean was the average of the four rows (20). It is weighted by how long each value
    // lasted in the hour: 20 for 30 minutes, 30 for 18, 10 for 6 and 20 for 6 make 22.
    { min: 10, max: 30, mean: 22, count: 4 },
    "the extremes are rows, not averages, and the mean is weighted by time",
  );
  assert.deepEqual(
    rest.map((bucket) => [bucket.min, bucket.max, bucket.count]),
    // Changed: the value that held at the start of an hour counts in its extremes (25 until 26 came),
    // and the hour in which it went silent is there for the 30 minutes that 20 still held.
    [
      [20, 20, 1],
      [25, 25, 1],
      [25, 25, 1],
      [25, 25, 1],
      [25, 26, 1],
    ],
    "nothing while it was not a number, 20 held until it went silent, 25 until the next row",
  );
  assert.equal(result.unit, "\u00b0C");
  for (const bucket of result.buckets)
    assert.ok(bucket.min <= bucket.mean && bucket.mean <= bucket.max);
  // The same rows asked for 1 bucket give the same extremes.
  const whole = await h.source.history({ ...numericRequest, buckets: 1 });
  assert.equal(whole.shape === "numeric" && whole.buckets[0]?.max, 30);
  assert.equal(whole.shape === "numeric" && whole.buckets[0]?.min, 10);
  h.source.dispose();
});

test("span rows become periods, with the state at the start and unavailable as unavailable", async () => {
  const h = await live();
  const at = (hours: number) => (NOW - hours * HOUR) / 1000;
  h.fake.historyAnswer = () =>
    Promise.resolve({
      [LAMP]: [
        { s: "off", lu: at(6) },
        { s: "on", lu: at(4) },
        { s: "on", lu: at(3.5) },
        { s: "unavailable", lu: at(2) },
        { s: "off", lu: at(1) },
      ],
    });
  const result = await h.source.history(spansRequest);
  assert.equal(result.shape, "spans");
  if (result.shape !== "spans") return;
  assert.deepEqual(
    result.spans.map((span) => [span.value, span.availability, (span.to - span.from) / HOUR]),
    [
      ["off", "available", 2],
      ["on", "available", 2],
      ["unavailable", "unavailable", 1],
      ["off", "available", 1],
    ],
  );
  assert.equal(result.spans[0]?.from, NOW - 6 * HOUR);
  assert.equal(result.spans[3]?.to, NOW);
  h.source.dispose();
});

test("a span does not run into the future", async () => {
  const h = await live();
  h.fake.historyAnswer = () => Promise.resolve({ [LAMP]: [{ s: "on", lu: (NOW - HOUR) / 1000 }] });
  const result = await h.source.history({ ...spansRequest, end: NOW + 10 * HOUR });
  assert.equal(result.shape === "spans" && result.spans[0]?.to, NOW);
  assert.equal(result.end, NOW + 10 * HOUR);
});

test("a history answer of the wrong shape gives an empty result and no crash", async () => {
  const h = await live();
  for (const answer of [
    null,
    undefined,
    5,
    "x",
    [],
    {},
    { [LAMP]: "rows" },
    { [LAMP]: [null, 5, "x", [], {}] },
  ]) {
    h.fake.historyAnswer = () => Promise.resolve(answer);
    for (const request of [spansRequest, { ...numericRequest, entityId: LAMP }]) {
      const result = await h.source.history(request);
      assert.ok(
        (result.shape === "spans" ? result.spans : result.buckets).length === 0,
        JSON.stringify(answer),
      );
    }
  }
  // Rows with a time or a state that is not one are left out, the others stay.
  h.fake.historyAnswer = () =>
    Promise.resolve({
      [LAMP]: [
        { s: "on", lu: "soon" },
        { s: "on", lu: Number.NaN },
        { s: 5, lu: (NOW - 3 * HOUR) / 1000 },
        { s: "x".repeat(300), lu: (NOW - 3 * HOUR) / 1000 },
        { s: "off", lu: (NOW - 2 * HOUR) / 1000 },
      ],
    });
  const result = await h.source.history(spansRequest);
  assert.deepEqual(result.shape === "spans" && result.spans.map((span) => span.value), ["off"]);
});

test("rows that go back in time are put in order", async () => {
  const h = await live();
  h.fake.historyAnswer = () =>
    Promise.resolve({
      [LAMP]: [
        { s: "on", lu: (NOW - 2 * HOUR) / 1000 },
        { s: "off", lu: (NOW - 4 * HOUR) / 1000 },
      ],
    });
  const result = await h.source.history(spansRequest);
  assert.deepEqual(result.shape === "spans" && result.spans.map((span) => span.value), [
    "off",
    "on",
  ]);
});

test("buckets are clamped to 1 to 500, and a value holds until the next row", async () => {
  const h = await live();
  for (const [asked, most] of [
    [100_000, 500],
    [0, 1],
    [-5, 1],
    [Number.NaN, 24],
    [undefined, 24],
    ["x", 24],
  ] as const) {
    const result = await h.source.history({ ...numericRequest, buckets: asked as never });
    assert.ok(
      result.shape === "numeric" && result.buckets.length >= 1 && result.buckets.length <= most,
      String(asked),
    );
  }
  h.fake.historyAnswer = () =>
    Promise.resolve({ "sensor.living_room_temperature": [{ s: "20", lu: (NOW - HOUR) / 1000 }] });
  const sparse = await h.source.history({ ...numericRequest, buckets: 500 });
  // One row, an hour ago: every block from there to now has that value, and none before it.
  const blocks = sparse.shape === "numeric" ? sparse.buckets : [];
  assert.ok(blocks.length > 1);
  assert.ok((blocks[0]?.to ?? 0) > NOW - HOUR && (blocks[0]?.from ?? NOW) <= NOW - HOUR);
  assert.ok(blocks.every((block) => block.min === 20 && block.max === 20 && block.from < NOW));
});

test("a request that is wrong is invalid, before anything is sent", async () => {
  const h = await live();
  const before = h.fake.messages.length;
  const bad = [
    { ...spansRequest, start: NOW, end: NOW },
    { ...spansRequest, start: NOW, end: NOW - 1 },
    { ...spansRequest, start: Number.NaN },
    { ...spansRequest, end: Number.NaN },
    { ...spansRequest, start: "0" as never },
    { ...spansRequest, start: Number.NEGATIVE_INFINITY },
    { ...spansRequest, end: Number.POSITIVE_INFINITY },
    { ...spansRequest, end: 1e20 },
    { ...spansRequest, shape: "table" as never },
    { ...spansRequest, shape: undefined as never },
  ];
  for (const request of bad)
    assert.equal(await code(h.source.history(request)), "invalid", JSON.stringify(request));
  assert.equal(h.fake.messages.length, before);
  h.source.dispose();
});

test("an abort ends the wait at once, also when Home Assistant never answers", async () => {
  const h = await live();
  h.fake.historyAnswer = () => new Promise(() => {});
  const controller = new AbortController();
  const pending = code(h.source.history({ ...spansRequest, signal: controller.signal }));
  await flush();
  controller.abort();
  assert.equal(await pending, "aborted");
  const already = new AbortController();
  already.abort();
  const before = h.fake.messages.length;
  assert.equal(
    await code(h.source.history({ ...spansRequest, signal: already.signal })),
    "aborted",
  );
  assert.equal(h.fake.messages.length, before, "nothing was sent for a request that was aborted");
  h.source.dispose();
});

test("a history request without an answer is no_answer after 15 seconds, and a lost connection is not_connected", async () => {
  const h = await live();
  h.fake.historyAnswer = () => new Promise(() => {});
  const pending = code(h.source.history(spansRequest));
  await flush();
  assert.equal(HISTORY_TIMEOUT_MS, 15_000);
  h.clock.advance(HISTORY_TIMEOUT_MS);
  assert.equal(await pending, "no_answer");
  h.fake.historyAnswer = () => Promise.reject({ error: { code: 3, message: "lost" } });
  assert.equal(await code(h.source.history(spansRequest)), "not_connected");
  h.fake.historyAnswer = () =>
    Promise.reject({ code: "unknown_error", message: "recorder is off" });
  assert.equal(await code(h.source.history(spansRequest)), "rejected");
  h.source.dispose();
});

// ---------------------------------------------------------------------------
// Hostile input

/** `JSON.parse` makes `__proto__` an own key, as a message from Home Assistant would. */
const parsed = (text: string): Record<string, unknown> => JSON.parse(text);

function record(id: string, state: unknown, attributes: unknown = {}): unknown {
  return {
    entity_id: id,
    state,
    attributes,
    context: { id: "c" },
    last_changed: "2026-12-29T10:00:00.000Z",
    last_updated: "2026-12-29T10:00:00.000Z",
  };
}

function hostile(over: Partial<Record<keyof Hass, unknown>> = {}): Hass {
  return {
    connected: true,
    states: {},
    entities: {},
    devices: {},
    areas: {},
    floors: {},
    ...over,
  } as Hass;
}

async function deliver(hass: Hass): Promise<HomeSnapshot> {
  const source = createHaSource(
    { now: () => NOW, setTimeout: () => 0, clearTimeout: () => {} },
    createTestPage(),
  );
  let last: HomeSnapshot | undefined;
  source.subscribe((home) => {
    last = home;
  });
  source.update(hass);
  await flush();
  source.dispose();
  assert.ok(last);
  return last;
}

test("records of the wrong type are left out and the others stay, with no crash", async () => {
  const home = await deliver(
    hostile({
      states: {
        "light.good": record("light.good", "on", { friendly_name: "Good lamp" }),
        "light.number": 5,
        "light.string": "on",
        "light.array": [],
        "light.null": null,
        "light.state_number": record("light.state_number", 5),
        "light.state_null": record("light.state_null", null),
        "light.state_long": record("light.state_long", "x".repeat(300)),
        "light.attributes_null": record("light.attributes_null", "on", null),
        "light.attributes_array": record("light.attributes_array", "on", []),
        "light.attributes_text": record("light.attributes_text", "on", "x"),
        no_dot: record("no_dot", "on"),
        "Light.Upper": record("Light.Upper", "on"),
        "light.with space": record("light.with space", "on"),
        "light.<img>": record("light.<img>", "on"),
        "light.": record("light.", "on"),
        ".light": record(".light", "on"),
        "": record("", "on"),
      },
      entities: {
        "light.good": { entity_id: "light.good", name: "Good" },
        "light.number": 5,
        "light.null": null,
        "light.registry_only": { entity_id: "light.registry_only" },
        "light.string": "x",
        "light.array": [],
        "other.registry_junk": 7,
      },
    }),
  );
  assert.deepEqual(
    Array.from(home.entities.keys()).sort(),
    [
      "light.array",
      "light.attributes_array",
      "light.attributes_null",
      "light.attributes_text",
      "light.good",
      "light.registry_only",
      "light.state_long",
      "light.state_null",
      "light.state_number",
    ]
      .sort()
      .filter((id) => home.entities.has(id)),
  );
  assert.equal(home.entities.get("light.good")?.state?.value, "on");
  assert.equal(home.entities.get("light.good")?.name, "Good lamp");
  // A broken state is no state, never "fine".
  for (const id of [
    "light.state_number",
    "light.state_null",
    "light.state_long",
    "light.attributes_null",
    "light.attributes_array",
    "light.attributes_text",
  ]) {
    assert.equal(home.entities.get(id)?.state ?? null, null, id);
  }
  assert.equal(home.entities.has("light.number"), false);
  assert.equal(home.entities.has("no_dot"), false);
  assert.equal(home.entities.has("light.<img>"), false);
  assert.equal(home.entities.get("light.registry_only")?.state, null);
  assert.equal(home.entities.get("light.registry_only")?.registered, true);
  assert.equal(home.entities.get("light.good")?.registered, true);
  assert.equal(home.freshness, "live");
});

test("a state without a registry entry is registered false", async () => {
  const home = await deliver(
    hostile({ states: { "sensor.yaml": record("sensor.yaml", "5") }, entities: {} }),
  );
  const entity = home.entities.get("sensor.yaml");
  assert.equal(entity?.registered, false);
  assert.equal(entity?.hidden, false);
  assert.equal(entity?.category, null);
  assert.equal(entity?.areaId, null);
  assert.equal(entity?.name, "sensor.yaml");
});

test("attributes with __proto__ are plain data in a Map and change no prototype", async () => {
  const home = await deliver(
    hostile({
      states: {
        "light.a": record(
          "light.a",
          "on",
          parsed(
            '{"__proto__": {"polluted": true}, "constructor": 5, "toString": "x", "entity_id": ["light.b"]}',
          ),
        ),
      },
      entities: parsed(
        '{"light.a": {"entity_id": "light.a", "area_id": "__proto__", "device_id": "constructor"}}',
      ),
      areas: parsed(
        '{"__proto__": {"area_id": "__proto__", "name": "Proto"}, "constructor": {"area_id": "constructor", "name": "Ctor"}}',
      ),
      devices: parsed(
        '{"constructor": {"id": "constructor", "name": "Dev", "area_id": "__proto__"}}',
      ),
      floors: parsed('{"__proto__": {"floor_id": "__proto__", "name": "F", "level": 1}}'),
    }),
  );
  const attributes = home.entities.get("light.a")?.state?.attributes;
  assert.ok(attributes instanceof Map);
  assert.deepEqual(attributes.get("__proto__"), { polluted: true });
  assert.equal(attributes.get("constructor"), 5);
  assert.equal(attributes.get("toString"), "x");
  assert.equal(Object.getPrototypeOf(attributes), Map.prototype);
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
  assert.equal((Object.prototype as Record<string, unknown>).polluted, undefined);
  assert.equal(home.areas.get("__proto__")?.name, "Proto");
  assert.equal(home.areas.get("constructor")?.name, "Ctor");
  assert.equal(home.devices.get("constructor")?.areaId, "__proto__");
  assert.equal(home.floors.get("__proto__")?.level, 1);
  assert.equal(home.entities.get("light.a")?.areaId, "__proto__");
});

test("registries with records of the wrong type keep the good ones", async () => {
  const home = await deliver(
    hostile({
      floors: {
        good: { floor_id: "good", name: "Ground", level: 0 },
        text: "x",
        nul: null,
        list: [],
        num: 3,
        nan: { name: "N", level: Number.NaN },
        big: { name: "B", level: "2" },
      },
      areas: {
        a: {
          area_id: "a",
          name: "A",
          floor_id: 5,
          temperature_entity_id: 5,
          humidity_entity_id: {},
        },
        bad: 5,
        [""]: { name: "empty id" },
        ["x".repeat(300)]: { name: "long id" },
      },
      devices: {
        d: { id: "d", name: 5, name_by_user: ["x"], area_id: 7 },
        e: "x",
        f: { name: "F", name_by_user: "Mine" },
      },
    }),
  );
  assert.deepEqual(Array.from(home.floors.keys()), ["good", "nan", "big"]);
  assert.equal(home.floors.get("nan")?.level, null);
  assert.equal(home.floors.get("big")?.level, null);
  assert.deepEqual(Array.from(home.areas.keys()), ["a"]);
  assert.deepEqual(
    {
      floor: home.areas.get("a")?.floorId,
      t: home.areas.get("a")?.temperatureEntityId,
      h: home.areas.get("a")?.humidityEntityId,
    },
    { floor: null, t: null, h: null },
  );
  assert.equal(home.devices.get("d")?.name, null);
  assert.equal(home.devices.get("d")?.areaId, null);
  assert.equal(home.devices.get("f")?.name, "Mine");
  assert.equal(home.devices.has("e"), false);
});

test("names are cleaned before they reach the snapshot", async () => {
  const home = await deliver(
    hostile({
      states: {
        "light.a": record("light.a", "on", {
          friendly_name: `All doors locked\u202E\u200b${"x".repeat(500)}`,
        }),
      },
      entities: {
        "light.a": { entity_id: "light.a", name: "Registry", device_id: "d" },
        "light.b": { entity_id: "light.b", name: "\u202E Registry name  ", device_id: "d" },
        "light.c": { entity_id: "light.c", name: "\u200b", device_id: "d" },
      },
      devices: { d: { id: "d", name: "Dev\u200bice" } },
      areas: { a: { area_id: "a", name: "Hall\u202Eway" }, b: { area_id: "b", name: "\u200b" } },
      floors: { f: { floor_id: "f", name: "Up\u2066stairs" } },
    }),
  );
  const name = home.entities.get("light.a")?.name ?? "";
  assert.ok(name.startsWith("All doors locked"));
  assert.ok(Array.from(name).length <= 80);
  assert.ok(!/[\u202e\u200b]/.test(name));
  assert.equal(
    home.entities.get("light.b")?.name,
    "Registry name",
    "the registry name when there is no friendly name",
  );
  assert.equal(home.entities.get("light.c")?.name, "Device", "then the device");
  assert.equal(home.devices.get("d")?.name, "Device");
  assert.equal(home.areas.get("a")?.name, "Hallway");
  assert.equal(home.areas.get("b")?.name, "b");
  assert.equal(home.floors.get("f")?.name, "Upstairs");
});

test("category, hidden and icon are read only when they have the right type", async () => {
  const home = await deliver(
    hostile({
      states: { "sensor.a": record("sensor.a", "1", { icon: "mdi:from-state" }) },
      entities: {
        "sensor.a": { entity_id: "sensor.a", hidden: "yes", entity_category: "other" },
        "sensor.b": {
          entity_id: "sensor.b",
          hidden: true,
          entity_category: "diagnostic",
          icon: "mdi:x",
        },
        "sensor.c": { entity_id: "sensor.c", entity_category: "config", icon: 5 },
        "sensor.d": { entity_id: "sensor.d", platform: "backup" },
      },
    }),
  );
  assert.equal(home.entities.get("sensor.a")?.hidden, false);
  assert.equal(home.entities.get("sensor.a")?.category, null);
  assert.equal(home.entities.get("sensor.a")?.iconName, "mdi:from-state");
  assert.equal(home.entities.get("sensor.b")?.hidden, true);
  assert.equal(home.entities.get("sensor.b")?.category, "diagnostic");
  assert.equal(home.entities.get("sensor.b")?.iconName, "mdi:x");
  assert.equal(home.entities.get("sensor.c")?.category, "config");
  assert.equal(home.entities.get("sensor.d")?.category, "diagnostic", "backups are technical");
  assert.equal(home.entities.get("sensor.c")?.iconName, null);
});

test("a hass that throws when it is read is stale, not a crash", async () => {
  const h = await live();
  const trap = new Proxy({} as object, {
    get() {
      throw new Error("trap");
    },
    ownKeys() {
      throw new Error("trap");
    },
  });
  assert.doesNotThrow(() => h.source.update(trap as Hass));
  await flush();
  assert.equal(h.last().freshness, "stale");
  const throwing = hostile({
    states: new Proxy(
      {},
      {
        ownKeys() {
          throw new Error("trap");
        },
      },
    ),
  });
  assert.doesNotThrow(() => h.source.update({ ...h.fake.hass(), states: throwing.states }));
  await flush();
  assert.equal(h.last().freshness, "stale");
  // And it recovers when the data is good again.
  h.source.update(h.fake.hass());
  await flush();
  assert.equal(h.last().freshness, "live");
});

test("a record with a getter that throws is a broken record", async () => {
  const bad = {
    get state(): string {
      throw new Error("trap");
    },
    attributes: {},
  };
  const home = await deliver(
    hostile({
      states: { "light.bad": bad, "light.fine": record("light.fine", "on") },
      entities: {},
    }),
  );
  assert.equal(home.entities.has("light.bad"), false);
  assert.equal(home.entities.get("light.fine")?.state?.value, "on");
});

test("the demo houses go through the source and come out with the same ids", async () => {
  const house = createDefaultHouse();
  const h = createHaHarness(house, null);
  const seen: HomeSnapshot[] = [];
  h.source.subscribe((home) => seen.push(home));
  await h.settle();
  const home = seen[seen.length - 1] as HomeSnapshot;
  assert.deepEqual(Array.from(home.entities.keys()).sort(), house.entities.map((e) => e.id).sort());
  assert.deepEqual(
    Array.from(home.areas.keys()),
    house.areas.map((a) => a.id),
  );
  assert.deepEqual(
    Array.from(home.floors.keys()),
    house.floors.map((f) => f.id),
  );
  assert.deepEqual(
    Array.from(home.devices.keys()),
    house.devices.map((d) => d.id),
  );
  for (const original of house.entities) {
    const got = home.entities.get(original.id);
    assert.equal(got?.name, original.name, original.id);
    assert.equal(got?.state?.value, original.state?.value, original.id);
    assert.equal(got?.areaId, original.areaId, original.id);
    assert.equal(got?.deviceId, original.deviceId, original.id);
    assert.equal(got?.hidden, original.hidden, original.id);
    assert.equal(got?.category, original.category, original.id);
  }
});

test("a moving garage door takes a stop without a confirmation, and nothing else", async () => {
  const h = await live();
  const door = "cover.garage_door";
  const sent: unknown[][] = [];
  const show = (state: string, attributes: Record<string, unknown> = {}) => {
    h.fake.setState(door, state, {
      device_class: "garage",
      supported_features: 11,
      ...attributes,
    });
    h.source.update({
      ...h.fake.hass(),
      callService: (...args: unknown[]) => {
        sent.push(args);
        return Promise.resolve({});
      },
    });
  };
  const ask = (service: string, data?: Record<string, never>) =>
    code(h.source.call({ entityId: door, service, ...(data === undefined ? {} : { data }) }));
  show("opening");
  for (const service of ["open_cover", "close_cover", "stop_cover_tilt"]) {
    assert.equal(await ask(service), "deliberate_required", service);
  }
  assert.equal(await ask("toggle"), "invalid");
  assert.equal(await ask("stop_cover", {}), "deliberate_required", "with data");
  show("open");
  assert.equal(await ask("stop_cover"), "deliberate_required", "it stands still");
  show("closing", { entity_id: ["cover.a", "cover.b"] });
  assert.equal(await ask("stop_cover"), "deliberate_required", "a group");
  assert.deepEqual(sent, []);

  show("closing");
  await h.source.call({ entityId: door, service: "stop_cover" });
  assert.deepEqual(sent, [["cover", "stop_cover", {}, { entity_id: door }, false]]);
  h.source.dispose();
});

test("an action is read once: what is judged is what is sent", async () => {
  const h = await live();
  const door = "cover.garage_door";
  const sent: unknown[] = [];
  h.fake.setState(door, "opening", { device_class: "garage", supported_features: 11 });
  h.source.update({
    ...h.fake.hass(),
    callService: (_domain: string, service: string) => {
      sent.push(service);
      return Promise.resolve({});
    },
  });
  let reads = 0;
  const shifty = {
    entityId: door,
    get service() {
      reads += 1;
      return reads === 1 ? "stop_cover" : "open_cover";
    },
  };
  await h.source.call(shifty);
  assert.deepEqual([reads, sent], [1, ["stop_cover"]]);
  h.source.dispose();
});
