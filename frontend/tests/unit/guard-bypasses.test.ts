import assert from "node:assert/strict";
import { test } from "node:test";
import { findGuardBypasses } from "../../../scripts/test-layout.mjs";

const files = (map: Record<string, string>) =>
  findGuardBypasses(Object.keys(map), (path) => map[path] ?? "");

test("a spec that imports test from playwright directly is reported", () => {
  const problems = files({
    "frontend/tests/browser/x.spec.ts": 'import { test, expect } from "@playwright/test";\n',
  });
  assert.equal(problems.length, 1);
  assert.match(problems[0] ?? "", /x\.spec\.ts:1 uses @playwright\/test directly/);
});

test("a type-only import is allowed", () => {
  assert.deepEqual(
    files({
      "frontend/tests/browser/x.spec.ts": 'import type { Page } from "@playwright/test";\n',
    }),
    [],
  );
});

test("fixtures.ts and the config may import playwright", () => {
  assert.deepEqual(
    files({
      "frontend/tests/browser/fixtures.ts": 'import { test as base } from "@playwright/test";\n',
      "frontend/tests/browser/playwright.config.ts":
        'import { defineConfig } from "@playwright/test";\n',
    }),
    [],
  );
});

test("allowOutsideRequests is only for outside-calls.spec.ts", () => {
  const problems = files({
    "frontend/tests/browser/a.spec.ts": 'import { allowOutsideRequests } from "./fixtures.ts";\n',
    "frontend/tests/browser/outside-calls.spec.ts": "allowOutsideRequests();\n",
  });
  assert.equal(problems.length, 1);
  assert.match(problems[0] ?? "", /a\.spec\.ts uses allowOutsideRequests/);
});
