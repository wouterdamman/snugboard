import assert from "node:assert/strict";
import { test } from "node:test";
import { isUnsupportedAtFloor, scan } from "../../../scripts/floor-lib.mjs";

const names = (text: string, kind: "ts" | "css") => scan(text, kind).map((hit) => hit.name);

test("planted JavaScript APIs newer than the floor are reported", () => {
  assert.deepEqual(names("[1].flatMap(x => x)", "ts"), ["flatMap"]);
  assert.deepEqual(names('Object.hasOwn(o, "a")', "ts"), ["hasOwn"]);
  assert.deepEqual(names("structuredClone(x)", "ts"), ["structuredClone"]);
  assert.deepEqual(names('"abc".replaceAll("a", "b")', "ts"), ["replaceAll"]);
  assert.deepEqual(names("[1].at(0)", "ts"), ["at"]);
});

test("JavaScript that is old enough is not reported", () => {
  assert.deepEqual(scan("[1].map(x => x)", "ts"), []);
  assert.deepEqual(scan("Object.keys(o)", "ts"), []);
});

test("planted CSS newer than the floor is reported", () => {
  assert.deepEqual(names(".a { display: flex; gap: 4px; }", "css"), ["gap"]);
  assert.deepEqual(names(".a { inset: 0; }", "css"), ["inset"]);
  assert.deepEqual(names(".a { aspect-ratio: 1 / 1; }", "css"), ["aspect-ratio"]);
  assert.deepEqual(names("a:focus-visible, b { outline: 1px solid; }", "css"), [":focus-visible"]);
  assert.deepEqual(names(".a { color: color-mix(in srgb, red, blue); }", "css"), ["color-mix()"]);
});

test("CSS that is old enough or allowed by the special rules is not reported", () => {
  assert.deepEqual(scan(".a { display: grid; gap: 4px; }", "css"), []);
  assert.deepEqual(scan("a:focus:not(:focus-visible) { outline: none; }", "css"), []);
  assert.deepEqual(scan(".a { display: flex; margin: 4px; }", "css"), []);
});

test("a floor-ok comment with a reason exempts the line", () => {
  const above = "// floor-ok: fallback is a manual loop below\nconst v = arr.flatMap((x) => x);";
  assert.deepEqual(scan(above, "ts"), []);
  const same = "const v = arr.flatMap((x) => x); // floor-ok: fallback is a manual loop below";
  assert.deepEqual(scan(same, "ts"), []);
});

test("a floor-ok comment without a reason is reported", () => {
  const hits = scan("// floor-ok:\nconst v = 1;", "ts");
  assert.deepEqual(
    hits.map((hit) => [hit.line, hit.name]),
    [[1, "floor-ok"]],
  );
});

test("css inside a css tagged template is scanned with the right line numbers", () => {
  const source = [
    "const a = 1;",
    "export const styles = css`",
    "  :host { display: block; }",
    "  .x { inset: 0; }",
    "`;",
  ].join("\n");
  assert.deepEqual(
    scan(source, "ts").map((hit) => [hit.line, hit.name]),
    [[4, "inset"]],
  );
});

test("a <style> element inside an html template is scanned as css", () => {
  const source = [
    "const t = html`",
    "  <style>",
    "    .x { aspect-ratio: 1; }",
    "  </style>",
    "`;",
  ].join("\n");
  assert.deepEqual(
    scan(source, "ts").map((hit) => [hit.line, hit.name]),
    [[3, "aspect-ratio"]],
  );
});

test("strings and comments do not produce hits", () => {
  assert.deepEqual(scan('const s = "[1].flatMap(x)"; // Object.hasOwn(o)', "ts"), []);
});

test("a support object with a version too new for chrome is unsupported", () => {
  assert.equal(isUnsupportedAtFloor({ chrome: { version_added: "69" } }), true);
});

test("a support object at the floor version is supported", () => {
  assert.equal(isUnsupportedAtFloor({ chrome: { version_added: "67" } }), false);
});

test("a ≤ version at or below the floor is supported", () => {
  assert.equal(isUnsupportedAtFloor({ edge: { version_added: "≤79" } }), false);
});

test("a ≤ version above the floor is unsupported", () => {
  assert.equal(isUnsupportedAtFloor({ edge: { version_added: "≤80" } }), true);
});

test("version_added false is unsupported", () => {
  assert.equal(isUnsupportedAtFloor({ edge: { version_added: false } }), true);
});

test("a statement with only flags is ignored", () => {
  assert.equal(
    isUnsupportedAtFloor({ chrome: { version_added: "90", flags: [{ type: "preference" }] } }),
    false,
  );
});

test("versions compare part by part, so 15.10 is newer than 15.4", () => {
  assert.equal(isUnsupportedAtFloor({ safari: { version_added: "15.10" } }), true);
  assert.equal(isUnsupportedAtFloor({ safari: { version_added: "15.4" } }), false);
});

test("a removal at or below the floor is unsupported", () => {
  assert.equal(
    isUnsupportedAtFloor({ chrome: { version_added: "1", version_removed: "67" } }),
    true,
  );
});
