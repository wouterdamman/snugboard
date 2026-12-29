import assert from "node:assert/strict";
import { test } from "node:test";
import { missingFeatures, panelAddress } from "../../src/start.ts";

const NEEDED = [
  "customElements",
  "ShadowRoot",
  "Map",
  "Promise",
  "fetch",
  "AbortController",
  "BigInt",
];
const all = () => Object.fromEntries(NEEDED.map((name) => [name, {}]));

test("a browser with everything misses nothing", () => {
  assert.deepEqual(missingFeatures(all()), []);
});

for (const name of NEEDED)
  test(`a browser without ${name} is too old`, () => {
    const win = all();
    delete win[name];
    assert.deepEqual(missingFeatures(win), [name]);
  });

test("the panel is the file next to this one, with the same version", () => {
  const base = "http://ha.example/snugboard_static/";
  assert.equal(
    panelAddress(`${base}snugboard-start.js?v=0123456789ab`),
    `${base}snugboard-panel.js?v=0123456789ab`,
  );
  assert.equal(panelAddress(`${base}snugboard-start.js`), `${base}snugboard-panel.js`);
  for (const other of [
    "",
    `${base}other.js`,
    `${base}snugboard-start.js?v=x"y`,
    "data:,snugboard-start.js",
  ])
    assert.equal(panelAddress(other), "", other);
});
