import assert from "node:assert/strict";
import { test } from "node:test";
import { LAMP_PARALLEL, switchLights } from "../../../src/cards/lamps.ts";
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
    assert.deepEqual(result, { total: 3, failed: 1 });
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
  assert.deepEqual(result, { total: 7, failed: 7 });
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
  assert.deepEqual(result, { total: 40, failed: 0 });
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
  assert.deepEqual(result, { total: 12, failed: 8 });
});

test("a call without an answer counts as failed after the limit", async () => {
  const result = await switchLights(
    ids(3),
    "turn_on",
    (action) =>
      action.entityId === "light.l1" ? new Promise<void>(() => undefined) : Promise.resolve(),
    () => true,
    20,
  );
  assert.deepEqual(result, { total: 3, failed: 1 });
});

test("a room without lights makes no call", async () => {
  const none = () => assert.fail("no call");
  assert.deepEqual(await switchLights([], "turn_on", none), { total: 0, failed: 0 });
});
