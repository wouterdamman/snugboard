import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { HISTORY_KINDS, historyDetail } from "../../../src/cards/history-event.ts";

const detail = (value: unknown) => historyDetail({ detail: value } as unknown as Event);

test("only a well-formed entity id is a detail", () => {
  assert.deepEqual(detail({ entityId: "light.a" }), { entityId: "light.a" });
  for (const bad of [
    null,
    undefined,
    5,
    "light.a",
    {},
    { entityId: 5 },
    { entityId: "x" },
    { entityId: "Light.A" },
  ]) {
    assert.equal(detail(bad), null, String(bad));
  }
});

test("the kinds with a history are the list of the contract", () => {
  assert.deepEqual(
    [...HISTORY_KINDS].sort(),
    [
      "light",
      "light_group",
      "switch",
      "door",
      "window",
      "garage_door",
      "gate",
      "motion",
      "lock",
      "temperature",
      "humidity",
      "battery",
    ].sort(),
  );
});

test("the history event file and the stand-in dialog have no way to call a service", () => {
  for (const path of [
    "../../../src/cards/history-event.ts",
    "../../../src/cards/history/history-dialog.ts",
  ]) {
    const text = readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8");
    assert.doesNotMatch(text, /\.call\(|startAction|runAction|createDeliberateIntent/);
  }
});
