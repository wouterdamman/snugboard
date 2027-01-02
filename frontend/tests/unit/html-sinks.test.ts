import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  DOWNLOAD_SOURCE,
  FOLDS_FILE,
  HEAR_REST_FILE,
  REST_FILE,
  START_SOURCE,
  STORAGE_FILE,
  scan,
  unlistedPlugins,
} from "../../../scripts/html-sinks-lib.mjs";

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

test("the file of the folded lists may use its own key and no other", () => {
  const source = readFileSync(new URL("../../src/modules/kept-folds.ts", import.meta.url), "utf8");
  assert.deepEqual(scan(source, FOLDS_FILE), []);
  assert.ok(scan(source).length > 0);
  for (const line of [
    'localStorage.getItem("snugboard.look")',
    'localStorage.removeItem("snugboard.folds")',
    'sessionStorage.getItem("snugboard.folds")',
    'localStorage.getItem("hassTokens")',
  ])
    assert.ok(scan(line, FOLDS_FILE).length > 0, line);
  assert.ok(scan('localStorage.getItem("snugboard.folds")', STORAGE_FILE).length > 0);
});

test("the files of a tablet at rest may use their own key, and one of them only reads it", () => {
  for (const file of [REST_FILE, HEAR_REST_FILE]) {
    const source = readFileSync(new URL(`../../../${file}`, import.meta.url), "utf8");
    assert.deepEqual(scan(source, file), []);
    assert.ok(scan(source).length > 0);
    assert.ok(scan('localStorage.getItem("snugboard.look")', file).length > 0);
  }
  assert.ok(scan('localStorage.setItem("snugboard.rest", "x")', HEAR_REST_FILE).length > 0);
});

test("only the first file for an old browser may load a script, and only the panel next to it", () => {
  const line = "script.src = panelAddress(src);";
  assert.deepEqual(scan(line, START_SOURCE), []);
  assert.equal(scan(line, "frontend/src/panel.ts").length, 1);
  assert.equal(scan("script.src = src;", START_SOURCE).length, 1);
  assert.equal(scan("script.src = panelAddress(src) + name;", START_SOURCE).length, 1);
});

test("only the download gives the browser an address, and only for text with the type of JSON", () => {
  const blob = 'new Blob([text], { type: "application/json" })';
  const line = `link.href = URL.createObjectURL(${blob});`;
  assert.deepEqual(scan(line, DOWNLOAD_SOURCE), []);
  assert.equal(scan(line, "frontend/src/edit/file-page.ts").length, 1);
  assert.equal(scan("link.href = text;", DOWNLOAD_SOURCE).length, 1);
  const page = line.replace("application/json", "text/html");
  assert.equal(scan(page, DOWNLOAD_SOURCE).length, 1);
  assert.equal(scan(line.replace(");", ") + text;"), DOWNLOAD_SOURCE).length, 1);
});
