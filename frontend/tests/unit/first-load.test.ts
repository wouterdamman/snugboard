import assert from "node:assert/strict";
import { test } from "node:test";
import { firstLoad, LIMITS, type Meta, sizeProblems } from "../../../scripts/first-load-lib.mjs";

const out = (bytes: number, inputs: Record<string, number>, imports: [string, string][] = []) => ({
  bytes,
  imports: imports.map(([path, kind]) => ({ path, kind })),
  inputs: Object.fromEntries(
    Object.entries(inputs).map(([name, bytesInOutput]) => [name, { bytesInOutput }]),
  ),
});
const meta = (extra: Record<string, number> = {}): Meta => ({
  outputs: {
    "dist/demo/demo.js": out(
      100,
      { "frontend/demo/main.ts": 60, "frontend/src/home/text.ts": 40 },
      [
        ["dist/demo/chunk-A.js", "import-statement"],
        ["dist/demo/chunk-C.js", "dynamic-import"],
      ],
    ),
    "dist/demo/chunk-A.js": out(50, { "node_modules/lit/index.js": 30, ...extra }, [
      ["dist/demo/chunk-B.js", "import-statement"],
      ["dist/demo/demo.js", "import-statement"],
    ]),
    "dist/demo/chunk-B.js": out(7, { "frontend/src/data/model.ts": 7 }),
    "dist/demo/chunk-C.js": out(900, { "frontend/src/icons/paths.ts": 900 }),
  },
});

test("the first load is the entry and what it imports directly, not what comes on demand", () => {
  const load = firstLoad(meta(), "demo.js");
  assert.equal(load.files, 3);
  assert.equal(load.total, 157);
  assert.deepEqual([load.product, load.demo, load.libraries], [47, 60, 30]);
  assert.deepEqual(sizeProblems(1000, load), []);
});

test("code that only the cards need is reported when it moves into the first load", () => {
  for (const source of [
    "frontend/src/icons/paths.ts",
    "frontend/src/i18n/nl-cards.ts",
    "frontend/src/cards/items/lamp-card.ts",
    "frontend/src/cards/base/item-card.ts",
  ]) {
    const problems = sizeProblems(1000, firstLoad(meta({ [source]: 5 }), "demo.js"));
    assert.equal(problems.length, 1, source);
    assert.ok(problems[0]?.startsWith(source));
  }
});

test("a size above its limit is reported, exactly the limit is not", () => {
  const load = firstLoad(meta(), "demo.js");
  const at = { ...load, product: LIMITS.productBytes };
  assert.deepEqual(sizeProblems(LIMITS.panelBytes, at), []);
  assert.match(sizeProblems(LIMITS.panelBytes + 1, at).join(), /^the panel is/);
  assert.match(sizeProblems(1000, { ...at, product: at.product + 1 }).join(), /first load is/);
});

test("measuring nothing is a failure, not a small page", () => {
  assert.equal(sizeProblems(0, firstLoad(meta(), "demo.js")).length, 1);
  assert.throws(() => firstLoad(meta(), "other.js"), /no output is called/);
});
