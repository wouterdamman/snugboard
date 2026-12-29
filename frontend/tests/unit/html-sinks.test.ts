import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { STORAGE_FILE, scan, unlistedPlugins } from "../../../scripts/html-sinks-lib.mjs";

// The cases live in JSON so that the lint rules that ban these names do not trip on this file.
const cases = JSON.parse(
  readFileSync(new URL("./html-sinks-cases.json", import.meta.url), "utf8"),
) as { bad: [string, string, string?][]; good: [string, string, string?][] };

// A third item is the path of the file the code is supposed to be in (the storage rule needs it).
for (const [name, code, file] of cases.bad) {
  test(`reported: ${name}`, () => {
    assert.ok(scan(code, file).length > 0, `not reported: ${code}`);
  });
}

for (const [name, code, file] of cases.good) {
  test(`allowed: ${name}`, () => {
    assert.deepEqual(scan(code, file), []);
  });
}

test("a grit rule that is not listed in biome.json is reported", () => {
  assert.deepEqual(
    unlistedPlugins(["lint/a.grit", "lint/b.grit"], '{"plugins":["./lint/a.grit"]}'),
    ["lint/b.grit"],
  );
});

test("the line number of a binding inside a template is right", () => {
  const code = ["const a = 1;", "const t = html`", "<p></p>", "<a href=$" + "{x}></a>`;", ""].join(
    "\n",
  );
  assert.equal(scan(code)[0]?.line, 4);
});

test("the real storage file passes its own rule, and only that file", () => {
  const source = readFileSync(new URL("../../src/layout/device-store.ts", import.meta.url), "utf8");
  assert.deepEqual(scan(source, STORAGE_FILE), []);
  assert.ok(scan(source, "frontend/src/layout/other.ts").length > 0);
  assert.ok(scan(source).length > 0);
});
