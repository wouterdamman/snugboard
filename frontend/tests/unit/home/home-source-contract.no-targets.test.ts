// A house without target entities (the empty house) runs the checks that need
// no targets, and the output names every check that is skipped for that reason.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { defineHomeSourceContract } from "./home-source-contract.ts";
import { createReferenceHarness } from "./support/reference-source.ts";

if (process.env.CONTRACT_NO_TARGETS === "1") {
  defineHomeSourceContract(
    "reference, empty house",
    () => createReferenceHarness(undefined, true),
    {
      targets: false,
    },
  );
} else {
  test("an empty house skips the checks that need targets, by name", () => {
    const env: NodeJS.ProcessEnv = { ...process.env, CONTRACT_NO_TARGETS: "1" };
    delete env.NODE_TEST_CONTEXT;
    const file = fileURLToPath(import.meta.url);
    const result = spawnSync(process.execPath, ["--test", "--test-reporter=spec", file], {
      env,
      encoding: "utf8",
    });
    assert.equal(result.status, 0, result.stdout + result.stderr);
    const out = result.stdout;
    for (const title of [
      "revisions only go up",
      "a deliberate action needs a matching and recent intent",
    ]) {
      assert.match(
        out,
        new RegExp(`reference, empty house: ${title}.*skipped: this house has no target entities`),
      );
    }
    assert.match(out, /✔ reference, empty house: reaches live and connected/);
    assert.match(out, /✔ reference, empty house: unknown entities and hostile ids/);
  });
}
