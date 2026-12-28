// The contract test must fail when a rule is broken. Each case runs the
// contract test against a reference source with one deliberate defect.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Break } from "./support/reference-source.ts";

const suite = fileURLToPath(new URL("./home-source-contract.test.ts", import.meta.url));
const defects: Break[] = [
  "sync",
  "stale",
  "deliberate",
  "identity",
  "proto",
  "peak",
  "queue",
  "targets",
  "group",
  "loading",
];

for (const defect of defects) {
  test(`contract test fails when the source is broken: ${defect}`, () => {
    // The test runner marks its children; a nested run must start clean.
    const env: NodeJS.ProcessEnv = { ...process.env, REFERENCE_BREAK: defect };
    delete env.NODE_TEST_CONTEXT;
    const result = spawnSync(process.execPath, ["--test", suite], {
      env,
      encoding: "utf8",
    });
    assert.notEqual(result.status, 0, `the contract test stayed green with defect "${defect}"`);
  });
}
