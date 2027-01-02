// One function for every action (contract 1.3, section 2): done, failed or unknown through
// source.call, never an expected state, and never a call for an entity that needs the dialog.
import assert from "node:assert/strict";
import { test } from "node:test";
import { ACTION_ANSWER_MS, runAction, runCall } from "../../../src/cards/base/action.ts";
import { type ActionContext, startAction } from "../../../src/cards/base/start-action.ts";
import { HomeSourceError, type HomeSourceErrorCode } from "../../../src/home/errors.ts";
import type { ActionRequest, HomeSource } from "../../../src/home/types.ts";
import { entity, snapshotOf } from "../data/support/snapshots.ts";

function sourceThat(call: (action: ActionRequest) => Promise<void>): HomeSource & {
  readonly calls: ActionRequest[];
} {
  const calls: ActionRequest[] = [];
  return {
    calls,
    call: (action) => {
      calls.push(action);
      return call(action);
    },
    subscribe: () => () => undefined,
    connection: () => "connected",
    freshness: () => "live",
    serverNow: () => Date.now(),
    history: () => Promise.reject(new Error("no")),
  };
}

const ok = () => Promise.resolve();
const light = { entityId: "light.lamp", service: "turn_on" };

test("done when the source resolves", async () => {
  const source = sourceThat(ok);
  assert.equal(await runAction(source, light), "done");
  assert.deepEqual(source.calls, [light]);
});

test("failed when the source refuses, with every code except the two that are unknown", async () => {
  const codes: HomeSourceErrorCode[] = [
    "not_connected",
    "unknown_entity",
    "unavailable",
    "deliberate_required",
    "rejected",
    "invalid",
    "failed",
  ];
  for (const code of codes) {
    const source = sourceThat(() => Promise.reject(new HomeSourceError(code, "no")));
    assert.equal(await runAction(source, light), "failed", code);
  }
  assert.equal(
    await runAction(
      sourceThat(() => Promise.reject(new Error("x"))),
      light,
    ),
    "failed",
  );
  assert.equal(
    await runAction(
      sourceThat(() => Promise.reject(null)),
      light,
    ),
    "failed",
  );
  assert.equal(
    await runAction(
      sourceThat(() => Promise.reject("text")),
      light,
    ),
    "failed",
  );
});

test("unknown when the call was sent and no answer came: never failed", async () => {
  for (const code of ["no_answer", "aborted"] as const) {
    const source = sourceThat(() => Promise.reject(new HomeSourceError(code, "no")));
    assert.equal(await runAction(source, light), "unknown", code);
  }
});

test("unknown after the time limit, and the late answer changes nothing", async () => {
  let release: () => void = () => undefined;
  const source = sourceThat(() => new Promise<void>((resolve) => (release = resolve)));
  assert.equal(await runAction(source, light, 5), "unknown");
  release();
  assert.ok(ACTION_ANSWER_MS >= 5_000, "the default limit is generous");
});

test("a call that throws at once is failed, and nothing escapes", async () => {
  const source = sourceThat(() => {
    throw new Error("sync");
  });
  assert.equal(await runAction(source, light), "failed");
  assert.equal(await runCall(() => undefined as unknown as Promise<void>, 50), "done");
});

test("no source is failed and sends nothing", async () => {
  assert.equal(await runAction(undefined, light), "failed");
  assert.equal(await runAction(null, light), "failed");
});

test("the outcome is one word and carries no state", async () => {
  const outcome = await runAction(sourceThat(ok), light);
  assert.equal(typeof outcome, "string");
  assert.ok(["done", "failed", "unknown"].includes(outcome));
});

const house = snapshotOf({
  entities: [
    entity("light.lamp", "off"),
    entity("lock.front", "locked"),
    entity("cover.garage", "closed", { device_class: "garage" }),
    entity("cover.blind", "open", { device_class: "blind" }),
  ],
});

function context(source: HomeSource | undefined, dialog: ActionContext["dialog"]): ActionContext {
  return { source, home: house, dialog };
}

/** Where the person tapped. A card always knows it. */
const TAP = { x: 1, y: 2 };

test("startAction runs an ordinary entity through the source", async () => {
  const source = sourceThat(ok);
  const dialog = { open: () => Promise.reject(new Error("no dialog for a lamp")) };
  assert.equal(await startAction(context(source, dialog), light, TAP), "done");
  assert.equal(
    await startAction(
      context(source, dialog),
      { entityId: "cover.blind", service: "close_cover" },
      TAP,
    ),
    "done",
  );
  assert.deepEqual(
    source.calls.map((c) => c.entityId),
    ["light.lamp", "cover.blind"],
  );
});

test("startAction never calls the source for an entity that needs the deliberate step", async () => {
  for (const [entityId, service] of [
    ["lock.front", "unlock"],
    ["cover.garage", "open_cover"],
    ["cover.garage", "toggle"],
  ] as const) {
    const source = sourceThat(ok);
    const asked: unknown[] = [];
    const dialog = {
      open: (request: unknown) => {
        asked.push(request);
        return Promise.resolve("cancelled" as const);
      },
    };
    assert.equal(
      await startAction(context(source, dialog), { entityId, service }, TAP),
      "cancelled",
    );
    assert.equal(source.calls.length, 0, `${entityId} ${service} sent nothing`);
    assert.deepEqual(asked, [{ entityId, service }]);
  }
});

test("startAction without a dialog does not start a deliberate action", async () => {
  const source = sourceThat(ok);
  assert.equal(
    await startAction(
      context(source, undefined),
      { entityId: "lock.front", service: "unlock" },
      TAP,
    ),
    "failed",
  );
  assert.equal(
    await startAction(context(source, null), { entityId: "lock.front", service: "unlock" }, TAP),
    "failed",
  );
  assert.equal(source.calls.length, 0);
});

test("startAction passes on what the dialog says, and nothing is cancelled that was sent", async () => {
  const results = [
    ["done", "done"],
    ["failed", "failed"],
    ["unknown", "unknown"],
    ["cancelled", "cancelled"],
    ["changed", "changed"],
    ["refused", "refused"],
  ] as const;
  for (const [said, expected] of results) {
    const dialog = { open: () => Promise.resolve(said) };
    const got = await startAction(
      context(sourceThat(ok), dialog),
      {
        entityId: "lock.front",
        service: "lock",
      },
      TAP,
    );
    assert.equal(got, expected, said);
  }
});

test("startAction drops a confirmation that a card made up", async () => {
  const source = sourceThat(ok);
  const forged = {
    entityId: "light.lamp",
    service: "turn_on",
    deliberate: { id: "x", entityId: "light.lamp", service: "turn_on", confirmedAt: 1 },
  } as unknown as ActionRequest;
  await startAction(context(source, undefined), forged, TAP);
  assert.equal(source.calls[0]?.deliberate, undefined);
});

test("startAction: no source, no home or an unknown entity is failed and sends nothing", async () => {
  const dialog = { open: () => Promise.resolve("done" as const) };
  assert.equal(await startAction({ source: undefined, home: house, dialog }, light, TAP), "failed");
  assert.equal(
    await startAction({ source: sourceThat(ok), home: undefined, dialog }, light, TAP),
    "failed",
  );
  const source = sourceThat(ok);
  assert.equal(
    await startAction(
      context(source, dialog),
      { entityId: "light.nothing", service: "turn_on" },
      TAP,
    ),
    "failed",
  );
  assert.equal(source.calls.length, 0);
});

test("a group that holds a lock needs the dialog too", async () => {
  const home = snapshotOf({
    entities: [
      entity("light.all", "on", { entity_id: ["light.lamp", "lock.front"] }),
      entity("lock.front", "locked"),
      entity("light.lamp", "on"),
    ],
  });
  const source = sourceThat(ok);
  let asked = 0;
  const dialog = {
    open: () => {
      asked += 1;
      return Promise.resolve("refused" as const);
    },
  };
  assert.equal(
    await startAction(
      { source, home, dialog },
      { entityId: "light.all", service: "turn_off" },
      TAP,
    ),
    "refused",
  );
  assert.equal(asked, 1);
  assert.equal(source.calls.length, 0);
});

/** A request whose fields count their reads and can answer another value from the second read on. */
function watchedRequest(then: { entityId?: string; service?: string }) {
  const reads = { entityId: 0, service: 0, data: 0 };
  const request = {
    get entityId() {
      reads.entityId += 1;
      return reads.entityId === 1 ? "lock.front" : (then.entityId ?? "lock.front");
    },
    get service() {
      reads.service += 1;
      return reads.service === 1 ? "unlock" : (then.service ?? "unlock");
    },
    get data() {
      reads.data += 1;
      return undefined;
    },
  };
  return { request, reads };
}

test("startAction reads each field of the request once, and what it decides on is what it hands on", async () => {
  const { request, reads } = watchedRequest({ entityId: "light.lamp", service: "turn_on" });
  const asked: unknown[] = [];
  const dialog = {
    open: (opened: unknown) => {
      asked.push(opened);
      return Promise.resolve("cancelled" as const);
    },
  };
  const source = sourceThat(ok);
  assert.equal(await startAction(context(source, dialog), request as never, TAP), "cancelled");
  assert.deepEqual(reads, { entityId: 1, service: 1, data: 1 });
  assert.deepEqual(asked, [{ entityId: "lock.front", service: "unlock" }]);
  assert.equal(source.calls.length, 0);
});

test("startAction for an ordinary entity also reads each field once and sends what it judged", async () => {
  const reads = { entityId: 0, service: 0, data: 0 };
  const request = {
    get entityId() {
      reads.entityId += 1;
      return reads.entityId === 1 ? "light.lamp" : "lock.front";
    },
    get service() {
      reads.service += 1;
      return reads.service === 1 ? "turn_on" : "unlock";
    },
    get data() {
      reads.data += 1;
      return undefined;
    },
  };
  const source = sourceThat(ok);
  assert.equal(await startAction(context(source, null), request as never, TAP), "done");
  assert.deepEqual(reads, { entityId: 1, service: 1, data: 1 });
  assert.deepEqual(source.calls, [{ entityId: "light.lamp", service: "turn_on" }]);
});

test("a request that throws when it is read is failed, and nothing is sent", async () => {
  const request = {
    get entityId(): string {
      throw new Error("boom");
    },
    service: "unlock",
  };
  const source = sourceThat(ok);
  assert.equal(await startAction(context(source, null), request as never, TAP), "failed");
  assert.equal(source.calls.length, 0);
});

test("a garage door that moves is stopped at once, and a second stop of that movement asks", async () => {
  const garage = (value: string, lastChanged: number) => {
    const door = entity("cover.garage", value, { device_class: "garage", supported_features: 11 });
    return { ...door, state: door.state && { ...door.state, lastChanged } };
  };
  const at = (value: string, lastChanged: number) =>
    snapshotOf({ entities: [garage(value, lastChanged)] });
  const stop = { entityId: "cover.garage", service: "stop_cover" };
  const asked: unknown[] = [];
  const dialog = {
    open: (request: unknown) => {
      asked.push(request);
      return Promise.resolve("cancelled" as const);
    },
  };
  let answer: () => Promise<void> = ok;
  const source = sourceThat(() => answer());
  const press = (home: ReturnType<typeof at>, from: HomeSource = source) =>
    startAction({ source: from, home, dialog }, stop, TAP);

  assert.equal(await press(at("opening", 1)), "done");
  assert.deepEqual(source.calls, [stop], "sent without a confirmation");
  assert.equal(await press(at("opening", 1)), "cancelled");
  assert.deepEqual([source.calls.length, asked.length], [1, 1], "the same movement asks");
  assert.equal(await press(at("closing", 2)), "done");
  assert.equal(source.calls.length, 2, "a new movement stops at once again");

  answer = () => Promise.reject(new HomeSourceError("rejected", "no"));
  assert.equal(await press(at("opening", 3)), "failed");
  answer = ok;
  assert.equal(await press(at("opening", 3)), "done", "a stop that failed may be tried again");
  assert.equal(asked.length, 1);

  // It stands still, or the data is old in the snapshot or in the source: the dialog decides.
  assert.equal(await press(at("open", 4)), "cancelled");
  assert.equal(await press({ ...at("opening", 5), freshness: "stale" }), "cancelled");
  assert.equal(await press(at("opening", 6), { ...source, freshness: () => "stale" }), "cancelled");
  const broken = {
    ...source,
    freshness: () => {
      throw new Error("x");
    },
  };
  assert.equal(await press(at("opening", 7), broken), "cancelled");
  assert.equal(source.calls.length, 4);
});
