import assert from "node:assert/strict";
import { test } from "node:test";
import {
  LAMP_ANSWER_MS,
  LAMP_PARALLEL,
  LAMP_TOTAL_MS,
  switchLights,
} from "../../../src/cards/lamps.ts";
import { HomeSourceError } from "../../../src/home/errors.ts";
import type { ActionRequest } from "../../../src/home/types.ts";

const ids = (count: number) => Array.from({ length: count }, (_, i) => `light.l${i}`);

test("one light that fails, at any place, does not stop the others", async () => {
  for (const bad of [0, 1, 2]) {
    const calls: ActionRequest[] = [];
    const result = await switchLights(ids(3), "turn_on", (action) => {
      calls.push(action);
      return action.entityId === `light.l${bad}`
        ? Promise.reject(new Error("unavailable"))
        : Promise.resolve();
    });
    assert.deepEqual(result, { total: 3, failed: 1, unknown: 0 });
    assert.deepEqual(
      calls,
      ids(3).map((entityId) => ({ entityId, service: "turn_on" })),
    );
  }
});

test("a call that throws at once counts as failed and stops nothing", async () => {
  let calls = 0;
  const result = await switchLights(ids(7), "turn_off", () => {
    calls += 1;
    throw new Error("sync");
  });
  assert.equal(calls, 7);
  assert.deepEqual(result, { total: 7, failed: 7, unknown: 0 });
});

test("lights are switched together, but never more than the limit at the same time", async () => {
  let running = 0;
  let most = 0;
  const result = await switchLights(ids(40), "turn_on", async () => {
    running += 1;
    most = Math.max(most, running);
    await new Promise((resolve) => setTimeout(resolve, 1));
    running -= 1;
  });
  assert.equal(most, LAMP_PARALLEL);
  assert.ok(LAMP_PARALLEL > 1);
  assert.deepEqual(result, { total: 40, failed: 0, unknown: 0 });
});

test("when the data turns old halfway, the rest gets no call and counts as failed", async () => {
  let calls = 0;
  const result = await switchLights(
    ids(12),
    "turn_on",
    async () => {
      calls += 1;
    },
    () => calls < 4,
  );
  assert.equal(calls, 4);
  assert.deepEqual(result, { total: 12, failed: 8, unknown: 0 });
});

const never = () => new Promise<void>(() => undefined);

test("a call without an answer is unknown, never failed", async () => {
  const result = await switchLights(
    ids(3),
    "turn_on",
    (action) => (action.entityId === "light.l1" ? never() : Promise.resolve()),
    () => true,
    { answerMs: 20, totalMs: 1000 },
  );
  assert.deepEqual(result, { total: 3, failed: 0, unknown: 1 });
});

test("a source that lost the answer, or was stopped, gives unknown; a refusal gives failed", async () => {
  const codes = ["no_answer", "aborted", "rejected"] as const;
  const result = await switchLights(ids(3), "turn_on", (action) =>
    Promise.reject(new HomeSourceError(codes[Number(action.entityId.slice(-1))] ?? "failed", "x")),
  );
  assert.deepEqual(result, { total: 3, failed: 1, unknown: 2 });
});

test("forty lights that never answer keep the button busy for the total time, not longer", async () => {
  let calls = 0;
  const start = Date.now();
  const result = await switchLights(
    ids(40),
    "turn_on",
    () => {
      calls += 1;
      return never();
    },
    () => true,
    { answerMs: 60, totalMs: 100 },
  );
  assert.ok(Date.now() - start < 400, `took ${Date.now() - start} ms`);
  // What was sent has no answer, the rest was never sent and did not switch.
  assert.ok(calls < 40);
  assert.deepEqual(result, { total: 40, failed: 40 - calls, unknown: calls });
  assert.ok(LAMP_TOTAL_MS < 8 * LAMP_ANSWER_MS);
});

test("a source that rejects with nothing, or gives no promise, does not break it", async () => {
  const nothing = await switchLights(ids(1), "turn_on", () => Promise.reject(undefined));
  assert.deepEqual(nothing, { total: 1, failed: 1, unknown: 0 });
  const none = await switchLights(ids(1), "turn_on", () => undefined as never);
  assert.deepEqual(none, { total: 1, failed: 0, unknown: 0 });
});

test("a room without lights makes no call", async () => {
  const none = () => assert.fail("no call");
  assert.deepEqual(await switchLights([], "turn_on", none), { total: 0, failed: 0, unknown: 0 });
});
