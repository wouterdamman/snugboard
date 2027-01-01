// The contract test that every HomeSource must pass: the demo source (0.5.1)
// and the real source (1.2). Each one gives a harness; this file does the rest.
// Run with `node --test`. Needs Node with type stripping (22.18 or newer).
// The rules for data come with the cards, which are not here.
import "../../../src/home/action-data.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { DELIBERATE_MAX_AGE_MS } from "../../../src/home/deliberate.ts";
import { createDeliberateIntent } from "../../../src/home/deliberate-intent.ts";
import { HomeSourceError } from "../../../src/home/errors.ts";
import type {
  ActionRequest,
  DeliberateIntent,
  HistoryResult,
  HomeSnapshot,
  HomeSource,
} from "../../../src/home/types.ts";

/**
 * What a source must hand over to be tested. The harness owns the fake world
 * behind the source (a demo clock, or a fake Home Assistant connection).
 */
export interface HomeSourceHarness {
  readonly source: HomeSource;
  /**
   * Lets everything that is waiting finish: first load, deliveries, actions.
   * Nothing may finish loading before the first call of `settle`.
   */
  settle(): Promise<void>;
  /** Cuts the connection. The source must notice. Call `settle` afterwards. */
  dropConnection(): Promise<void>;
  /**
   * Brings the connection back. It does not settle: afterwards `connection()`
   * says "connected" but the new data has not arrived, so the freshness is
   * still "stale" until `settle` is called.
   */
  restoreConnection(): Promise<void>;
  /** The time the source uses, in milliseconds since the epoch. */
  now(): number;
  /**
   * The time of Home Assistant in this world, in milliseconds since the epoch, as `serverNow()`
   * must say it (to the second), or null when the source has no way to know it.
   */
  serverTime(): number | null;
  /**
   * Null when the house has nothing to act on (the empty house). The checks
   * that need target entities are then reported as skipped, by name.
   */
  readonly targets: HarnessTargets | null;
  dispose(): void;
}

export interface HarnessTargets {
  /** An entity that accepts service "toggle" and has states "on" and "off". */
  readonly routine: string;
  /** A lock. Takes lock and unlock. Home Assistant has no lock.toggle. */
  readonly deliberate: string;
  /** An entity with a numeric history, such as a temperature sensor. */
  readonly numeric: string;
  /** An entity with a history of states, such as a lamp. */
  readonly spans: string;
  /** An entity of the old `group` domain, which has no actions. */
  readonly group: string;
  /** A cover with device class garage. Takes open_cover and close_cover. */
  readonly garage: string;
  /** An alarm panel. Takes alarm_arm_home and alarm_disarm. */
  readonly alarm: string;
  /** A scene whose entity_id attribute lists a lock. Takes turn_on. */
  readonly scene: string;
}

type TargetedHarness = HomeSourceHarness & { readonly targets: HarnessTargets };

export interface ContractOptions {
  /** False for a house without target entities. Default true. */
  readonly targets?: boolean;
}

export type HarnessFactory = () => Promise<HomeSourceHarness> | HomeSourceHarness;

const HOUR = 3_600_000;

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  assert.fail("expected the promise to reject");
}

function code(error: unknown): string {
  assert.ok(error instanceof HomeSourceError, `expected HomeSourceError, got ${String(error)}`);
  return error.code;
}

/** Collects every snapshot the source delivers. */
function collect(source: HomeSource) {
  const seen: HomeSnapshot[] = [];
  const unsubscribe = source.subscribe((home) => seen.push(home));
  return {
    seen,
    unsubscribe,
    last(): HomeSnapshot {
      const home = seen[seen.length - 1];
      assert.ok(home, "no snapshot was delivered");
      return home;
    },
  };
}

function checkSnapshot(home: HomeSnapshot): void {
  for (const [id, entity] of home.entities) {
    assert.equal(entity.id, id, "entity id must equal its map key");
    assert.equal(entity.domain, id.split(".")[0], `domain of ${id}`);
    assert.ok(entity.name.length > 0, `name of ${id} must not be empty`);
    assert.ok(entity.category === null || ["config", "diagnostic"].includes(entity.category));
    if (entity.state !== null) {
      assert.equal(typeof entity.state.value, "string");
      const special = { unavailable: "unavailable", unknown: "unknown" } as Record<string, string>;
      const expected = Object.hasOwn(special, entity.state.value)
        ? special[entity.state.value]
        : "available";
      assert.equal(entity.state.availability, expected, `availability of ${id}`);
      assert.ok(entity.state.attributes instanceof Map, "attributes must be a Map");
    }
  }
  for (const [id, floor] of home.floors) assert.equal(floor.id, id);
  for (const [id, area] of home.areas) assert.equal(area.id, id);
  for (const [id, device] of home.devices) assert.equal(device.id, id);
  // A snapshot may only say "live" while the connection is up.
  if (home.freshness === "live") assert.equal(home.connection, "connected");
  if (home.freshness === "stale") assert.notEqual(home.staleSince, null);
  else assert.equal(home.staleSince, null);
  if (home.freshness === "loading") assert.equal(home.entities.size, 0);
}

function checkHistory(result: HistoryResult, start: number, end: number): void {
  assert.equal(result.start, start);
  assert.equal(result.end, end);
  if (result.shape === "spans") {
    let previousTo = start;
    for (const span of result.spans) {
      assert.ok(span.from >= previousTo, "spans are in order and do not overlap");
      assert.ok(span.to >= span.from && span.to <= end && span.from >= start);
      previousTo = span.to;
    }
  } else {
    let previousTo = start;
    for (const bucket of result.buckets) {
      assert.ok(bucket.from >= previousTo, "buckets are in order and do not overlap");
      assert.ok(bucket.to >= bucket.from && bucket.to <= end && bucket.from >= start);
      assert.ok(bucket.min <= bucket.mean && bucket.mean <= bucket.max, "min <= mean <= max");
      assert.ok(bucket.count >= 1);
      previousTo = bucket.to;
    }
  }
}

function peak(result: HistoryResult): number {
  assert.equal(result.shape, "numeric");
  return Math.max(...result.buckets.map((b) => b.max));
}

/** Registers the whole contract under `name`. Call it once per source. */
export function defineHomeSourceContract(
  name: string,
  factory: HarnessFactory,
  options: ContractOptions = {},
): void {
  const hasTargets = options.targets !== false;
  async function withHarness(run: (h: HomeSourceHarness) => Promise<void>): Promise<void> {
    const harness = await factory();
    try {
      await run(harness);
    } finally {
      harness.dispose();
    }
  }
  const t = (title: string, run: (h: HomeSourceHarness) => Promise<void>) =>
    test(`${name}: ${title}`, () => withHarness(run));
  // A check that needs target entities. Without them it is skipped, and the
  // test output says so by name.
  const tt = (title: string, run: (h: TargetedHarness) => Promise<void>) =>
    test(
      `${name}: ${title}`,
      hasTargets ? {} : { skip: "skipped: this house has no target entities" },
      () =>
        withHarness(async (h) => {
          assert.ok(
            h.targets,
            "the harness must give targets, or define the contract with { targets: false }",
          );
          await run(h as TargetedHarness);
        }),
    );

  if (!hasTargets) {
    // Guard: `{ targets: false }` is only for a house with nothing in it. A
    // house with any entity must run the whole suite.
    t("a house declared without targets really has no entities and no targets", async (h) => {
      assert.equal(
        h.targets,
        null,
        "targets must be null when the contract is defined with { targets: false }",
      );
      const c = collect(h.source);
      await h.settle();
      assert.equal(
        c.last().entities.size,
        0,
        "this house has entities: define the contract without { targets: false }",
      );
    });
  }

  t("delivers a snapshot after subscribe, never during it", async (h) => {
    let during = false;
    let calls = 0;
    let inside = true;
    const stop = h.source.subscribe(() => {
      calls += 1;
      if (inside) during = true;
    });
    inside = false;
    assert.equal(calls, 0, "no call before subscribe returned");
    await h.settle();
    assert.equal(during, false);
    assert.ok(calls >= 1, "at least one snapshot after subscribe");
    stop();
  });

  t("reaches live and connected, and every snapshot is well formed", async (h) => {
    const c = collect(h.source);
    await h.settle();
    for (const home of c.seen) checkSnapshot(home);
    assert.equal(c.last().freshness, "live");
    assert.equal(c.last().connection, "connected");
    assert.equal(h.source.connection(), "connected");
  });

  tt("revisions only go up", async (h) => {
    const c = collect(h.source);
    await h.settle();
    await h.source.call({ entityId: h.targets.routine, service: "toggle" });
    await h.settle();
    const revisions = c.seen.map((s) => s.revision);
    assert.ok(revisions.length >= 2);
    for (let i = 1; i < revisions.length; i += 1) {
      assert.ok(
        (revisions[i] ?? 0) > (revisions[i - 1] ?? 0),
        `revision ${revisions[i]} after ${revisions[i - 1]}`,
      );
    }
  });

  tt("unsubscribe stops deliveries and may be called twice", async (h) => {
    const c = collect(h.source);
    await h.settle();
    c.unsubscribe();
    c.unsubscribe();
    const count = c.seen.length;
    await h.source.call({ entityId: h.targets.routine, service: "toggle" });
    await h.settle();
    assert.equal(c.seen.length, count);
  });

  tt("a listener that throws does not stop another one", async (h) => {
    h.source.subscribe(() => {
      throw new Error("listener failure");
    });
    const c = collect(h.source);
    await h.settle();
    await h.source.call({ entityId: h.targets.routine, service: "toggle" });
    await h.settle();
    assert.ok(c.seen.length >= 2);
  });

  tt("an action changes that entity only and keeps the others identical", async (h) => {
    const c = collect(h.source);
    await h.settle();
    const before = c.last();
    const id = h.targets.routine;
    const was = before.entities.get(id)?.state?.value;
    assert.ok(was === "on" || was === "off", `routine target starts on or off, was ${was}`);
    await h.source.call({ entityId: id, service: "toggle" });
    await h.settle();
    const after = c.last();
    assert.notEqual(after.entities.get(id)?.state?.value, was);
    assert.ok(after.revision > before.revision);
    for (const [other, entity] of before.entities) {
      if (other !== id)
        assert.equal(after.entities.get(other), entity, `${other} must keep its identity`);
    }
  });

  // The five checks below use a lock. Every source calls the same shared
  // function, so a source that forgets one part fails the check named for it.
  async function lockCall(h: TargetedHarness, c: ReturnType<typeof collect>) {
    await h.settle();
    const id = h.targets.deliberate;
    const was = c.last().entities.get(id)?.state?.value;
    const service = was === "locked" ? "unlock" : "lock";
    const base = { entityId: id, service };
    const intent = (over: Partial<DeliberateIntent> = {}): DeliberateIntent => ({
      ...createDeliberateIntent(base, h.now()),
      ...over,
    });
    const refused = async (action: ActionRequest, why: string) => {
      assert.equal(code(await rejection(h.source.call(action))), "deliberate_required", why);
      await h.settle();
      assert.equal(c.last().entities.get(id)?.state?.value, was, `${why}: nothing changed`);
    };
    return { id, was, service, base, intent, refused };
  }

  tt("a lock needs a confirmation for this entity, this service and this data", async (h) => {
    const c = collect(h.source);
    const { id, was, service, base, intent, refused } = await lockCall(h, c);
    await refused({ ...base }, "no confirmation");
    await refused(
      { ...base, deliberate: intent({ entityId: h.targets.routine }) },
      "a confirmation for another entity",
    );
    await refused(
      { ...base, deliberate: intent({ service: service === "lock" ? "unlock" : "lock" }) },
      "a confirmation for another service",
    );
    await refused(
      { ...base, data: { code: "1" }, deliberate: intent() },
      "a confirmation made for other data",
    );
    await refused(
      { ...base, data: { code: "1" }, deliberate: intent({ data: { code: "2" } }) },
      "a confirmation with other data",
    );
    await h.source.call({ ...base, deliberate: intent() });
    await h.settle();
    assert.notEqual(c.last().entities.get(id)?.state?.value, was, "a good confirmation works");
  });

  tt("a confirmation from the future, not a finite time, or too old, is refused", async (h) => {
    const c = collect(h.source);
    const { base, intent, refused } = await lockCall(h, c);
    const now = h.now();
    await refused({ ...base, deliberate: intent({ confirmedAt: now + 60_000 }) }, "the future");
    await refused({ ...base, deliberate: intent({ confirmedAt: Number.NaN }) }, "NaN");
    await refused(
      { ...base, deliberate: intent({ confirmedAt: Number.POSITIVE_INFINITY }) },
      "Infinity",
    );
    await refused(
      { ...base, deliberate: intent({ confirmedAt: Number.NEGATIVE_INFINITY }) },
      "-Infinity",
    );
    await refused(
      { ...base, deliberate: intent({ confirmedAt: now - DELIBERATE_MAX_AGE_MS - 1 }) },
      "older than the limit",
    );
  });

  tt("one confirmation is good for one call", async (h) => {
    const c = collect(h.source);
    const { id, was, service, base, intent } = await lockCall(h, c);
    const once = intent();
    await h.source.call({ ...base, deliberate: once });
    await h.settle();
    const changed = c.last().entities.get(id)?.state?.value;
    assert.notEqual(changed, was);
    const back = service === "lock" ? "unlock" : "lock";
    // The same confirmation again, for the same call: refused.
    assert.equal(
      code(await rejection(h.source.call({ ...base, deliberate: once }))),
      "deliberate_required",
      "the same call again",
    );
    await h.settle();
    assert.equal(c.last().entities.get(id)?.state?.value, changed, "nothing changed again");
    assert.ok(back);
  });

  tt("toggle is refused for a lock, a garage door and an alarm panel", async (h) => {
    const c = collect(h.source);
    await h.settle();
    for (const id of [h.targets.deliberate, h.targets.garage, h.targets.alarm]) {
      const base = { entityId: id, service: "toggle" };
      for (const deliberate of [undefined, createDeliberateIntent(base, h.now())]) {
        assert.equal(
          code(await rejection(h.source.call({ ...base, ...(deliberate ? { deliberate } : {}) }))),
          "invalid",
          `toggle on ${id}`,
        );
      }
    }
    await h.settle();
    assert.ok(c.last().entities.size > 0);
  });

  tt("a confirmed call is refused while the data is not live", async (h) => {
    const c = collect(h.source);
    const { id, was, service, base } = await lockCall(h, c);
    await h.dropConnection();
    await h.restoreConnection();
    // The connection is back, the new data has not arrived: no settle yet.
    assert.equal(h.source.connection(), "connected");
    assert.equal(c.last().freshness, "stale", "the data is stale until it is refreshed");
    assert.equal(
      code(
        await rejection(
          h.source.call({
            ...base,
            deliberate: createDeliberateIntent({ entityId: id, service }, h.now()),
          }),
        ),
      ),
      "not_connected",
    );
    await h.settle();
    assert.equal(c.last().entities.get(id)?.state?.value, was, "nothing changed");
  });

  tt("a garage door, an alarm panel and a scene with a lock need a confirmation too", async (h) => {
    const c = collect(h.source);
    await h.settle();
    const stateOf = (id: string) => c.last().entities.get(id)?.state?.value;
    // The service depends on the state, so that the call always changes something.
    const cases = [
      {
        id: h.targets.garage,
        service: stateOf(h.targets.garage) === "open" ? "close_cover" : "open_cover",
        changes: true,
      },
      {
        id: h.targets.alarm,
        service: stateOf(h.targets.alarm) === "armed_home" ? "alarm_disarm" : "alarm_arm_home",
        changes: true,
      },
      { id: h.targets.scene, service: "turn_on", changes: false },
    ];
    for (const { id, service, changes } of cases) {
      const was = c.last().entities.get(id)?.state?.value;
      const base = { entityId: id, service };
      assert.equal(
        code(await rejection(h.source.call(base))),
        "deliberate_required",
        `${id} without`,
      );
      assert.equal(
        code(
          await rejection(
            h.source.call({
              ...base,
              deliberate: createDeliberateIntent({ entityId: id, service: "other" }, h.now()),
            }),
          ),
        ),
        "deliberate_required",
        `${id} with the wrong service`,
      );
      await h.settle();
      assert.equal(c.last().entities.get(id)?.state?.value, was, `${id} unchanged`);
      await h.source.call({ ...base, deliberate: createDeliberateIntent(base, h.now()) });
      await h.settle();
      if (changes) assert.notEqual(c.last().entities.get(id)?.state?.value, was, `${id} changed`);
    }
  });

  tt("service data is a plain object with valid values", async (h) => {
    const c = collect(h.source);
    await h.settle();
    const before = c.last();
    const hidden = Object.defineProperty({}, "area_id", { value: "garage" });
    const bad: [string, unknown][] = [
      ["a Map with a target", new Map([["area_id", "garage"]])],
      ["a target in the prototype", Object.create({ area_id: "garage" })],
      ["a target that is not enumerable", hidden],
      ["null", null],
      ["an empty list", []],
      ["not a number", { brightness: Number.NaN }],
      ["a list as value", { brightness: ["garage"] }],
      ["a number as text", { brightness: "50" }],
    ];
    for (const [name, data] of bad) {
      const request = { entityId: h.targets.routine, service: "toggle", data: data as never };
      assert.equal(code(await rejection(h.source.call(request))), "invalid", name);
    }
    await h.settle();
    for (const [id, entity] of before.entities)
      assert.equal(c.last().entities.get(id), entity, `${id} unchanged`);
  });

  tt("service data may not name targets, and the group domain has no actions", async (h) => {
    const c = collect(h.source);
    await h.settle();
    const before = c.last();
    const keys = ["entity_id", "area_id", "device_id", "floor_id", "label_id", "Area_Id", "target"];
    const intent = createDeliberateIntent(
      { entityId: h.targets.deliberate, service: "unlock" },
      h.now(),
    );
    for (const key of keys) {
      for (const [entityId, deliberate] of [
        [h.targets.routine, undefined],
        [h.targets.deliberate, intent],
      ] as const) {
        const request = {
          entityId,
          service: deliberate ? "unlock" : "toggle",
          data: { [key]: "x" },
          ...(deliberate ? { deliberate } : {}),
        };
        assert.equal(
          code(await rejection(h.source.call(request))),
          "invalid",
          `${key} on ${entityId}`,
        );
      }
    }
    assert.equal(
      code(await rejection(h.source.call({ entityId: h.targets.group, service: "toggle" }))),
      "invalid",
    );
    assert.equal(
      code(await rejection(h.source.call({ entityId: h.targets.group, service: "turn_off" }))),
      "invalid",
    );
    await h.settle();
    for (const [id, entity] of before.entities)
      assert.equal(c.last().entities.get(id), entity, `${id} unchanged`);
    // plain data is fine
    await h.source.call({
      entityId: h.targets.routine,
      service: "turn_on",
      data: { brightness: 50 },
    });
  });

  t("unknown entities and hostile ids reject with unknown_entity", async (h) => {
    await h.settle();
    for (const entityId of [
      "light.does_not_exist",
      "__proto__",
      "constructor",
      "toString",
      "light.__proto__",
      "",
    ]) {
      assert.equal(
        code(await rejection(h.source.call({ entityId, service: "toggle" }))),
        "unknown_entity",
        entityId,
      );
    }
  });

  t("a lost connection is shown as stale, and live again after it returns", async (h) => {
    const c = collect(h.source);
    await h.settle();
    const live = c.last();
    await h.dropConnection();
    await h.settle();
    assert.notEqual(h.source.connection(), "connected");
    const stale = c.last();
    assert.equal(stale.freshness, "stale");
    assert.notEqual(stale.staleSince, null);
    assert.equal(stale.entities.size, live.entities.size, "the last known data stays");
    for (const home of c.seen) checkSnapshot(home);
    await h.restoreConnection();
    await h.settle();
    assert.equal(h.source.connection(), "connected");
    assert.equal(c.last().freshness, "live");
    assert.equal(c.last().staleSince, null);
  });

  t("freshness() says at this moment what the snapshots say", async (h) => {
    const c = collect(h.source);
    assert.equal(h.source.freshness(), "loading", "before the first data");
    await h.settle();
    assert.equal(h.source.freshness(), "live");
    assert.equal(c.last().freshness, "live");
    await h.dropConnection();
    await h.settle();
    assert.equal(h.source.freshness(), "stale", "the connection is down");
    assert.equal(c.last().freshness, "stale");
    await h.restoreConnection();
    await h.settle();
    assert.equal(h.source.freshness(), "live");
  });

  t(
    "serverNow() is the time of Home Assistant, or null, and never the clock of the tablet",
    async (h) => {
      await h.settle();
      const known = h.serverTime();
      const said = h.source.serverNow();
      if (known === null) {
        assert.equal(said, null, "a source that cannot know the time must say null");
        return;
      }
      assert.equal(typeof said, "number", "this house knows the time of Home Assistant");
      assert.ok(Number.isFinite(said), "a time is a finite number");
      assert.ok(Math.abs((said as number) - known) <= 1_000, `said ${said}, true time ${known}`);
    },
  );

  tt("calls and history before the first data are refused and not queued", async (h) => {
    // No settle yet: the source is still loading.
    const c = collect(h.source);
    const id = h.targets.routine;
    assert.equal(
      code(await rejection(h.source.call({ entityId: id, service: "toggle" }))),
      "not_connected",
    );
    const end = h.serverTime() ?? h.now();
    assert.equal(
      code(
        await rejection(
          h.source.history({
            entityId: h.targets.numeric,
            start: end - HOUR,
            end,
            shape: "numeric",
          }),
        ),
      ),
      "not_connected",
    );
    await h.settle();
    const home = c.last();
    assert.equal(home.freshness, "live");
    // The refused toggle was not applied later.
    const first = home.entities.get(id)?.state?.value;
    await h.settle();
    assert.equal(c.last().entities.get(id)?.state?.value, first);
    await h.source.call({ entityId: id, service: "toggle" });
    await h.settle();
    assert.notEqual(c.last().entities.get(id)?.state?.value, first);
  });

  tt("calls and history are refused while the connection is down, never queued", async (h) => {
    await h.settle();
    await h.dropConnection();
    await h.settle();
    assert.equal(
      code(await rejection(h.source.call({ entityId: h.targets.routine, service: "toggle" }))),
      "not_connected",
    );
    const end = h.serverTime() ?? h.now();
    assert.equal(
      code(
        await rejection(
          h.source.history({
            entityId: h.targets.numeric,
            start: end - HOUR,
            end,
            shape: "numeric",
          }),
        ),
      ),
      "not_connected",
    );
    await h.restoreConnection();
    await h.settle();
    await h.source.call({ entityId: h.targets.routine, service: "toggle" });
  });

  tt(
    "numeric history: ordered, min <= mean <= max, and a longer period never has a lower peak",
    async (h) => {
      await h.settle();
      const end = h.serverTime() ?? h.now();
      const short = await h.source.history({
        entityId: h.targets.numeric,
        start: end - 6 * HOUR,
        end,
        shape: "numeric",
        buckets: 24,
      });
      const long = await h.source.history({
        entityId: h.targets.numeric,
        start: end - 48 * HOUR,
        end,
        shape: "numeric",
        buckets: 24,
      });
      checkHistory(short, end - 6 * HOUR, end);
      checkHistory(long, end - 48 * HOUR, end);
      assert.ok(peak(long) >= peak(short), "peak of the longer period >= peak of the shorter");
      assert.ok(short.shape === "numeric" && short.buckets.length > 0);
      const clamped = await h.source.history({
        entityId: h.targets.numeric,
        start: end - 6 * HOUR,
        end,
        shape: "numeric",
        buckets: 100000,
      });
      assert.ok(
        clamped.shape === "numeric" && clamped.buckets.length <= 500,
        "buckets are clamped to 500",
      );
    },
  );

  tt("span history: ordered, inside the period", async (h) => {
    await h.settle();
    const end = h.serverTime() ?? h.now();
    const result = await h.source.history({
      entityId: h.targets.spans,
      start: end - 24 * HOUR,
      end,
      shape: "spans",
    });
    checkHistory(result, end - 24 * HOUR, end);
    assert.ok(result.shape === "spans" && result.spans.length > 0);
  });

  tt("history refuses a wrong request and a stopped one", async (h) => {
    await h.settle();
    const end = h.serverTime() ?? h.now();
    assert.equal(
      code(
        await rejection(
          h.source.history({
            entityId: h.targets.numeric,
            start: end,
            end: end - HOUR,
            shape: "numeric",
          }),
        ),
      ),
      "invalid",
    );
    assert.equal(
      code(
        await rejection(
          h.source.history({ entityId: "__proto__", start: end - HOUR, end, shape: "numeric" }),
        ),
      ),
      "unknown_entity",
    );
    const controller = new AbortController();
    const pending = h.source.history({
      entityId: h.targets.numeric,
      start: end - HOUR,
      end,
      shape: "numeric",
      signal: controller.signal,
    });
    controller.abort();
    assert.equal(code(await rejection(pending)), "aborted");
  });
}
