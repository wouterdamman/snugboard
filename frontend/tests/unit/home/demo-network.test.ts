// Proves the slow, offline and dropping networks of the demo source. Every wait is
// on a manual clock: the test moves time, nothing waits for real.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createManualClock, DEMO_START } from "../../../demo/clock.ts";
import { createDemoSource } from "../../../demo/source.ts";
import type { Clock, DemoHouse } from "../../../demo/types.ts";
import { HomeSourceError } from "../../../src/home/errors.ts";
import type {
  Entity,
  HistoryRequest,
  HistoryResult,
  HomeSnapshot,
  HomeSource,
} from "../../../src/home/types.ts";
import { defineHomeSourceContract, type HomeSourceHarness } from "./home-source-contract.ts";

const HOUR = 3_600_000;
/** Whole hours, so every sample sits on the same grid. */
const START = 1_800_000_000_000;

function entityOf(id: string, value: string, attributes: Record<string, unknown> = {}): Entity {
  return {
    id,
    domain: id.split(".")[0] ?? "",
    name: id,
    deviceId: null,
    areaId: null,
    hidden: false,
    category: null,
    registered: true,
    iconName: null,
    state: {
      value,
      availability: "available",
      attributes: new Map(Object.entries(attributes)),
      lastChanged: START,
    },
  };
}

const entities: Entity[] = [
  entityOf("light.lamp", "on"),
  entityOf("light.other", "off"),
  entityOf("lock.door", "locked"),
  entityOf("sensor.temperature", "21.5", { unit_of_measurement: "C" }),
  entityOf("group.all_lights", "on", { entity_id: ["light.lamp", "light.other"] }),
  entityOf("cover.garage_door", "closed", { device_class: "garage" }),
  entityOf("alarm_control_panel.home", "disarmed"),
  entityOf("scene.good_night", "2026-01-01T00:00:00+00:00", {
    entity_id: ["light.lamp", "lock.door"],
  }),
];

function historyOf(request: HistoryRequest): HistoryResult {
  const { entityId, start, end } = request;
  if (request.shape === "spans") {
    return {
      shape: "spans",
      entityId,
      start,
      end,
      spans: [{ from: start, to: end, value: "on", availability: "available" }],
    };
  }
  return {
    shape: "numeric",
    entityId,
    start,
    end,
    unit: "C",
    buckets: [{ from: start, to: end, mean: 21, min: 20, max: 22, count: 1 }],
  };
}

function testHouse(): DemoHouse {
  return {
    id: "default",
    seed: 1,
    floors: [],
    areas: [],
    devices: [],
    entities,
    history: historyOf,
  };
}

/** Lets the subscribers and the promise callbacks run. */
async function flush(): Promise<void> {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
}

function watch(source: HomeSource): HomeSnapshot[] {
  const seen: HomeSnapshot[] = [];
  source.subscribe((home) => seen.push(home));
  return seen;
}

function latest(seen: HomeSnapshot[]): HomeSnapshot {
  const home = seen[seen.length - 1];
  assert.ok(home, "no snapshot was delivered");
  return home;
}

function stateOf(seen: HomeSnapshot[], id: string): string | undefined {
  return latest(seen).entities.get(id)?.state?.value;
}

async function rejection(promise: Promise<unknown>): Promise<HomeSourceError> {
  try {
    await promise;
  } catch (error) {
    assert.ok(error instanceof HomeSourceError, `expected HomeSourceError, got ${String(error)}`);
    return error;
  }
  assert.fail("expected the promise to reject");
}

/** Records how a promise ends, without awaiting it. */
function track<T>(promise: Promise<T>) {
  const state: { settled: boolean; value?: T; error?: unknown } = { settled: false };
  promise.then(
    (value) => {
      state.settled = true;
      state.value = value;
    },
    (error: unknown) => {
      state.settled = true;
      state.error = error;
    },
  );
  return state;
}

function codeOf(error: unknown): string | undefined {
  return error instanceof HomeSourceError ? error.code : undefined;
}

test("slow: loading until 3000 ms, live at exactly 3000 ms, no entity before", async () => {
  const clock = createManualClock(START);
  const source = createDemoSource(testHouse(), "slow", clock);
  const seen = watch(source);
  await flush();
  assert.equal(latest(seen).freshness, "loading");
  assert.equal(latest(seen).entities.size, 0);
  assert.equal(latest(seen).connection, "connected");
  clock.advance(2_999);
  await flush();
  assert.equal(latest(seen).freshness, "loading");
  assert.equal(latest(seen).entities.size, 0);
  clock.advance(1);
  await flush();
  assert.equal(latest(seen).freshness, "live");
  assert.equal(latest(seen).connection, "connected");
  assert.equal(latest(seen).entities.size, entities.length);
  source.dispose();
});

test("slow: calls and history during loading reject not_connected and queue nothing", async () => {
  const clock = createManualClock(START);
  const source = createDemoSource(testHouse(), "slow", clock);
  const seen = watch(source);
  const call = await rejection(source.call({ entityId: "light.lamp", service: "toggle" }));
  assert.equal(call.code, "not_connected");
  assert.match(call.message, /still loading/);
  const history = await rejection(
    source.history({
      entityId: "sensor.temperature",
      start: START - HOUR,
      end: START,
      shape: "numeric",
    }),
  );
  assert.equal(history.code, "not_connected");
  assert.match(history.message, /still loading/);
  clock.advance(10_000);
  await flush();
  assert.equal(stateOf(seen, "light.lamp"), "on", "the refused call was not queued");
  source.dispose();
});

test("slow: an action resolves at +1500 ms and the entity changes only then", async () => {
  const clock = createManualClock(START);
  const source = createDemoSource(testHouse(), "slow", clock);
  const seen = watch(source);
  clock.advance(3_000);
  await flush();
  const started = clock.now();
  const call = track(source.call({ entityId: "light.lamp", service: "toggle" }));
  clock.advance(1_499);
  await flush();
  assert.equal(call.settled, false, "not resolved at +1499 ms");
  assert.equal(stateOf(seen, "light.lamp"), "on", "no state change before the action resolves");
  clock.advance(1);
  await flush();
  assert.equal(call.settled, true, "resolved at +1500 ms");
  assert.equal(call.error, undefined);
  assert.equal(stateOf(seen, "light.lamp"), "off");
  // The time of a change is the time of the house, which starts at DEMO_START and not at the clock.
  assert.equal(
    latest(seen).entities.get("light.lamp")?.state?.lastChanged,
    DEMO_START + (started - START) + 1_500,
  );
  source.dispose();
});

test("slow: history resolves at +2000 ms", async () => {
  const clock = createManualClock(START);
  const source = createDemoSource(testHouse(), "slow", clock);
  watch(source);
  clock.advance(3_000);
  await flush();
  const end = clock.now();
  const request = track(
    source.history({ entityId: "sensor.temperature", start: end - HOUR, end, shape: "numeric" }),
  );
  clock.advance(1_999);
  await flush();
  assert.equal(request.settled, false, "not resolved at +1999 ms");
  clock.advance(1);
  await flush();
  assert.equal(request.settled, true, "resolved at +2000 ms");
  assert.equal(request.value?.shape, "numeric");
  source.dispose();
});

test("slow: an abort during the 2 s history wait rejects aborted and clears the timer", async () => {
  const clock = createManualClock(START);
  const handles: unknown[] = [];
  const cleared: unknown[] = [];
  const spied: Clock & { advance(ms: number): void } = {
    now: () => clock.now(),
    setTimeout: (callback, ms) => {
      const handle = clock.setTimeout(callback, ms);
      handles.push(handle);
      return handle;
    },
    clearTimeout: (handle) => {
      cleared.push(handle);
      clock.clearTimeout(handle);
    },
    advance: (ms) => clock.advance(ms),
  };
  const source = createDemoSource(testHouse(), "slow", spied);
  watch(source);
  spied.advance(3_000);
  await flush();
  const controller = new AbortController();
  const request = track(
    source.history({
      entityId: "sensor.temperature",
      start: START - HOUR,
      end: START,
      shape: "numeric",
      signal: controller.signal,
    }),
  );
  const timer = handles[handles.length - 1];
  spied.advance(1_000);
  await flush();
  assert.equal(request.settled, false);
  controller.abort();
  await flush();
  assert.equal(request.settled, true);
  assert.equal(codeOf(request.error), "aborted");
  assert.ok(cleared.includes(timer), "the 2 s timer was cleared");
  spied.advance(5_000);
  await flush();
  assert.equal(request.value, undefined, "nothing resolves after the abort");
  source.dispose();
});

test("slow: a connection drop during the action wait rejects not_connected and changes nothing", async () => {
  const clock = createManualClock(START);
  const source = createDemoSource(testHouse(), "slow", clock);
  const seen = watch(source);
  clock.advance(3_000);
  await flush();
  const call = track(source.call({ entityId: "light.lamp", service: "toggle" }));
  clock.advance(500);
  source.dropConnection();
  clock.advance(1_000);
  await flush();
  assert.equal(call.settled, true);
  assert.equal(codeOf(call.error), "not_connected");
  assert.equal(stateOf(seen, "light.lamp"), "on", "nothing changed");
  source.dispose();
});

test("offline: never connects, however long it waits", async () => {
  const clock = createManualClock(START);
  const source = createDemoSource(testHouse(), "offline", clock);
  const seen = watch(source);
  clock.advance(HOUR);
  await flush();
  assert.equal(latest(seen).connection, "offline");
  assert.equal(latest(seen).freshness, "loading");
  assert.equal(latest(seen).entities.size, 0);
  assert.equal(source.connection(), "offline");
  const call = await rejection(source.call({ entityId: "light.lamp", service: "toggle" }));
  assert.equal(call.code, "not_connected");
  const history = await rejection(
    source.history({
      entityId: "sensor.temperature",
      start: START - HOUR,
      end: START,
      shape: "numeric",
    }),
  );
  assert.equal(history.code, "not_connected");
  source.restoreConnection();
  clock.advance(HOUR);
  await flush();
  assert.equal(source.connection(), "offline", "a restore does not connect an offline network");
  assert.equal(latest(seen).connection, "offline");
  assert.equal(latest(seen).freshness, "loading");
  source.dispose();
});

test("dropping: exact transitions over 70 s, and freshness and connection never disagree", async () => {
  const clock = createManualClock(START);
  const source = createDemoSource(testHouse(), "dropping", clock);
  const seen = watch(source);
  const transitions: Array<{
    at: number;
    connection: string;
    freshness: string;
    staleSince: number | null;
  }> = [];
  // Checkpoints: just before and exactly at each drop and each restore.
  const checkpoints = [
    0, 7_999, 8_000, 12_999, 13_000, 32_999, 33_000, 37_999, 38_000, 57_999, 58_000, 62_999, 63_000,
    70_000,
  ];
  let previous = 0;
  for (const at of checkpoints) {
    clock.advance(at - previous);
    previous = at;
    await flush();
    const home = latest(seen);
    const last = transitions[transitions.length - 1];
    if (
      last === undefined ||
      last.connection !== home.connection ||
      last.freshness !== home.freshness
    ) {
      transitions.push({
        at,
        connection: home.connection,
        freshness: home.freshness,
        staleSince: home.staleSince === null ? null : home.staleSince - START,
      });
    }
  }
  assert.deepEqual(transitions, [
    { at: 0, connection: "connected", freshness: "live", staleSince: null },
    { at: 8_000, connection: "reconnecting", freshness: "stale", staleSince: 8_000 },
    { at: 13_000, connection: "connected", freshness: "live", staleSince: null },
    { at: 33_000, connection: "reconnecting", freshness: "stale", staleSince: 33_000 },
    { at: 38_000, connection: "connected", freshness: "live", staleSince: null },
    { at: 58_000, connection: "reconnecting", freshness: "stale", staleSince: 58_000 },
    { at: 63_000, connection: "connected", freshness: "live", staleSince: null },
  ]);
  for (const home of seen) {
    if (home.freshness === "live") assert.equal(home.connection, "connected");
    assert.equal(home.staleSince === null, home.freshness !== "stale");
  }
  source.dispose();
});

test("dropping: a manual drop cancels the cycle, and the cycle resumes after restore", async () => {
  const clock = createManualClock(START);
  const source = createDemoSource(testHouse(), "dropping", clock);
  const seen = watch(source);
  clock.advance(4_000);
  await flush();
  source.dropConnection();
  await flush();
  clock.advance(60_000);
  await flush();
  assert.equal(latest(seen).connection, "reconnecting", "no automatic restore after a manual drop");
  assert.equal(latest(seen).freshness, "stale");
  source.restoreConnection();
  await flush();
  assert.equal(source.connection(), "connected");
  clock.advance(0);
  await flush();
  assert.equal(latest(seen).freshness, "live");
  clock.advance(19_999);
  await flush();
  assert.equal(latest(seen).connection, "connected", "still live 1 ms before the 20 s");
  clock.advance(1);
  await flush();
  assert.equal(latest(seen).connection, "reconnecting", "the cycle drops again after 20 s");
  assert.equal(latest(seen).freshness, "stale");
  source.dispose();
});

test("dropping: dispose cancels the cycle timers", async () => {
  const clock = createManualClock(START);
  const source = createDemoSource(testHouse(), "dropping", clock);
  watch(source);
  clock.advance(0);
  source.dispose();
  clock.advance(100_000);
  assert.equal(source.connection(), "connected", "no drop after dispose");
});

/**
 * The slow network answers only when the clock moves. The harness moves the clock
 * in small steps until each call or history request is done, so the shared
 * contract can await them like any other source. Nothing waits for real.
 */
function slowHarness(): HomeSourceHarness {
  const clock = createManualClock(START);
  const inner = createDemoSource(testHouse(), "slow", clock);
  async function drive<T>(work: Promise<T>): Promise<T> {
    let done = false;
    work.then(
      () => {
        done = true;
      },
      () => {
        done = true;
      },
    );
    for (let steps = 0; steps < 1_000 && !done; steps += 1) {
      await flush();
      if (!done) clock.advance(100);
    }
    assert.ok(done, "the request never finished");
    return work;
  }
  const source: HomeSource = {
    subscribe: (listener) => inner.subscribe(listener),
    connection: () => inner.connection(),
    freshness: () => inner.freshness(),
    serverNow: () => inner.serverNow(),
    call: (action) => drive(inner.call(action)),
    history: (request) => drive(inner.history(request)),
  };
  return {
    source,
    async settle() {
      clock.advance(3_000);
      clock.advance(0);
      await flush();
    },
    async dropConnection() {
      inner.dropConnection();
      await flush();
    },
    async restoreConnection() {
      inner.restoreConnection();
      await flush();
    },
    now: () => clock.now(),
    serverTime: () => DEMO_START + (clock.now() - START),
    targets: {
      routine: "light.lamp",
      deliberate: "lock.door",
      numeric: "sensor.temperature",
      spans: "light.lamp",
      group: "group.all_lights",
      garage: "cover.garage_door",
      alarm: "alarm_control_panel.home",
      scene: "scene.good_night",
    },
    dispose: () => inner.dispose(),
  };
}

defineHomeSourceContract("demo slow", () => slowHarness());
