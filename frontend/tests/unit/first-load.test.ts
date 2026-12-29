import assert from "node:assert/strict";
import { test } from "node:test";
import {
  firstLoad,
  LIMITS,
  type Meta,
  ON_DEMAND_ENTRIES,
  onDemandBytes,
  sizeProblems,
} from "../../../scripts/first-load-lib.mjs";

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
    "frontend/src/layout/lazy-cell.ts",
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

/** A build where the cards and the history dialog are files of their own, as in the demo. */
const withCards = (cardsBytes: number, historyBytes: number): Meta => {
  const base = meta();
  const entry = (bytes: number, entryPoint: string, imports: [string, string][]) => ({
    ...out(bytes, {}, imports),
    entryPoint,
  });
  return {
    outputs: {
      ...base.outputs,
      "dist/demo/chunk-D.js": entry(cardsBytes, ON_DEMAND_ENTRIES.cards, [
        ["dist/demo/chunk-A.js", "import-statement"],
        ["dist/demo/chunk-E.js", "import-statement"],
      ]),
      "dist/demo/chunk-E.js": out(30, {}),
      "dist/demo/chunk-F.js": entry(historyBytes, ON_DEMAND_ENTRIES.history, [
        ["dist/demo/chunk-E.js", "import-statement"],
        ["dist/demo/chunk-B.js", "import-statement"],
      ]),
    },
  };
};

test("the files on demand are counted without the first load, and the history without the cards", () => {
  const sizes = onDemandBytes(withCards(400, 90), "demo.js");
  // The cards: their own file and chunk-E. Chunk-A and chunk-B are in the first load already.
  assert.equal(sizes.cards, 430);
  // The history: only its own file, because chunk-E came with the cards.
  assert.equal(sizes.history, 90);
});

test("the files on demand have a size limit: over it is reported, exactly it is not", () => {
  const load = firstLoad(meta(), "demo.js");
  const fine = { cards: LIMITS.cardFileBytes, history: LIMITS.historyFileBytes };
  assert.deepEqual(sizeProblems(1000, load, fine), []);
  assert.match(
    sizeProblems(1000, load, { ...fine, cards: fine.cards + 1 }).join(),
    /Cards view .* fetched on demand are is \d+ bytes, the limit is \d+/,
  );
  assert.match(
    sizeProblems(1000, load, { ...fine, history: fine.history + 1 }).join(),
    /history dialog .* the limit is/,
  );
  assert.equal(sizeProblems(1000, load, { cards: 0, history: 5 }).length, 1);
});

test("a build without the cards is a failure of the check, not a small build", () => {
  assert.throws(() => onDemandBytes(meta(), "demo.js"), /no output starts at/);
});
