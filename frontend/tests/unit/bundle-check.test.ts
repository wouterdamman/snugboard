import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import {
  bundleProblems,
  FONT_SUMS,
  fileProblems,
  LONG_RANDOM_MIN,
} from "../../../scripts/bundle-check-lib.mjs";
import { buildEntries, verifyPackage, writeZip } from "../../../scripts/package-lib.mjs";

const dot = (...p: (string | number)[]) => p.join(".");
const joined = bundleProblems;
const run = (text: string) => joined("x.js", text).join("\n");

test("a clean bundle text has no problems", () => {
  const text = `class A extends HTMLElement{static x="snugboard-panel";svg="http://www.w3.org/2000/svg"}
  /* https://www.apache.org/licenses/LICENSE-2.0 */ const longWord = "${"a".repeat(80)}";`;
  assert.deepEqual(joined("x.js", text), []);
});

test("a URL outside the allow list is reported with the URL", () => {
  assert.match(
    run('fetch("https://cdn.invalid.example/lib.js")'),
    /not on the allow list: https:\/\/cdn\.invalid\.example\/lib\.js/,
  );
  assert.match(run('new WebSocket("wss://host.invalid.example/ws")'), /not on the allow list/);
  assert.match(run("http://www.w3.org/2000/svgX"), /not on the allow list/);
});

test("private data patterns are reported without the value", () => {
  const out = run(`const host = "${dot(10, 99, 99, 99)}";`);
  assert.match(out, /private-ipv4/);
  assert.equal(out.includes("99"), false);
});

test("access_token and refresh_token are reported", () => {
  assert.match(run("const a = hass.auth.data.access_token;"), /access_token or refresh_token/);
  assert.match(run('"Refresh_Token"'), /access_token or refresh_token/);
});

test("a long random-looking string is reported, a long plain word is not", () => {
  const random = "aB3dE5fG7hJ9kL1mN3pQ5rS7tU9vW1xY3zA5bC7d"; // 40 characters, letters and digits
  assert.equal(random.length, LONG_RANDOM_MIN);
  assert.match(run(`const k = "${random}";`), /long random-looking string of 40 characters/);
  assert.deepEqual(joined("x.js", `const k = "${random.slice(0, 39)}";`), []);
  assert.deepEqual(joined("x.js", `const k = "${"abcdefghij".repeat(6)}";`), []);
});

function pkg(panel: string): Buffer {
  const text = (s: string) => Buffer.from(s, "utf8");
  const files = [
    { path: "LICENSE", data: text("licence") },
    { path: "__init__.py", data: text("# init") },
    { path: "frontend/snugboard-panel.js", data: text(panel + " ".repeat(1200)) },
    { path: "frontend/snugboard-start.js", data: text("const b = 1;") },
    {
      path: "manifest.json",
      data: text(JSON.stringify({ domain: "snugboard", version: "1.0.0" })),
    },
  ];
  return writeZip(buildEntries(files, "1.0.0").entries);
}

test("package --verify reports a bad bundle and accepts a clean one", () => {
  assert.deepEqual(verifyPackage(pkg("const a = 1;")), []);
  assert.match(
    verifyPackage(pkg('fetch("https://cdn.invalid.example/x.js")')).join("\n"),
    /frontend\/snugboard-panel\.js: a URL that is not on the allow list/,
  );
});

test("the outline of one of our icons is no secret, a string next to it still is", () => {
  const paths = readFileSync(new URL("../../src/icons/paths.ts", import.meta.url), "utf8");
  const outline = /"([Mm][^"]{60,})"/.exec(paths)?.[1] ?? "";
  const random = "aB3dE5fG7hJ9kL1mN3pQ5rS7tU9vW1xY3zA5bC7d";
  assert.deepEqual(joined("x.js", `a="${outline}"`), []);
  assert.match(run(`a="${outline}",b="${random}"`), /long random-looking string of 40/);
  assert.match(run(`a="${random}${outline}"`), /long random-looking string/);
});

test("the fonts are exactly the files that we looked at, with their licence", () => {
  const folder = new URL("../../fonts/", import.meta.url);
  const fonts = readdirSync(folder).filter((name) => name.endsWith(".woff2"));
  assert.deepEqual(fonts.sort(), [...FONT_SUMS.keys()].sort());
  for (const name of fonts) {
    const data = readFileSync(new URL(name, folder));
    assert.deepEqual(fileProblems(name, data), []);
    data[data.length - 1] = (data[data.length - 1] ?? 0) ^ 1;
    assert.match(fileProblems(name, data).join(), /not one of the fonts/);
  }
  for (const name of ["legible", "round"]) {
    const licence = readFileSync(new URL(`${name}-OFL.txt`, folder), "utf8");
    assert.match(licence, /^Copyright .+ Project Authors/);
    assert.match(licence, /SIL OPEN FONT LICENSE Version 1\.1/i);
  }
});
