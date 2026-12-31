import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { build } from "esbuild";
import { FONT_OPTIONS } from "../../../scripts/build-lib.mjs";
import {
  isUnsupportedAtFloor,
  nodeOnlyLeaks,
  nodeOnlyProblems,
  scan,
} from "../../../scripts/floor-lib.mjs";

const names = (text: string, kind: "ts" | "css") => scan(text, kind).map((hit) => hit.name);
const nodeOnly: unknown = JSON.parse(
  readFileSync(new URL("../../../scripts/floor-node-only.json", import.meta.url), "utf8"),
);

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

test("a member declared in our file and only read is not reported", () => {
  const source = [
    "interface Row { at: number; flatMap: string; }",
    "const r = {} as Row;",
    "const a = r.at + 1;",
    "const b = r.flatMap;",
  ].join("\n");
  assert.deepEqual(scan(source, "ts"), []);
});

test("a read of a too-new name that nothing declares is still reported", () => {
  assert.deepEqual(names("const b = r.flatMap;", "ts"), ["flatMap"]);
});

test("a method call is reported even when our file declares the name", () => {
  const source = "interface List { at(i: number): number; }\nconst v = list.at(0);";
  assert.deepEqual(names(source, "ts"), ["at"]);
  assert.deepEqual(names("const v = list.flatMap?.((x) => x);", "ts"), ["flatMap"]);
});

test("a name declared in another of our files is a read that is not reported", () => {
  const declaredMembers = new Set(["at"]);
  assert.deepEqual(scan("const a = r.at;", "ts", undefined, { declaredMembers }), []);
  assert.deepEqual(
    scan("const a = r.at(0);", "ts", undefined, { declaredMembers }).map((hit) => hit.name),
    ["at"],
  );
});

test("an imported name is ours, so calling it is not reported", () => {
  const source = 'import { structuredClone } from "./util.ts";\nconst v = structuredClone(x);';
  assert.deepEqual(scan(source, "ts"), []);
});

test("the node-only list is well formed", () => {
  assert.deepEqual(nodeOnlyProblems(nodeOnly), []);
  assert.notDeepEqual(nodeOnlyProblems([{ file: "a.ts", reason: " " }]), []);
  assert.notDeepEqual(nodeOnlyProblems([{ file: "a.js", reason: "why" }]), []);
});

test("the leak check reports a listed file that the bundle includes", () => {
  const metafile = {
    inputs: { "frontend/src/index.ts": {}, "frontend/src/design/generate.ts": {} },
  };
  assert.deepEqual(nodeOnlyLeaks(metafile, ["frontend/src/design/generate.ts"]), [
    "frontend/src/design/generate.ts",
  ]);
  assert.deepEqual(
    nodeOnlyLeaks({ inputs: { "frontend/src/index.ts": {} } }, ["frontend/src/design/generate.ts"]),
    [],
  );
});

test("no node-only file is bundled into the browser entry", async () => {
  const root = new URL("../../../", import.meta.url);
  const result = await build({
    entryPoints: ["frontend/src/index.ts"],
    absWorkingDir: root.pathname,
    bundle: true,
    write: false,
    metafile: true,
    format: "esm",
    outdir: "unused",
    ...FONT_OPTIONS,
    logLevel: "silent",
  });
  if (!result.metafile) throw new Error("esbuild returned no metafile");
  // The bundle must really contain the entry, or an empty bundle would pass the check.
  assert.ok(Object.keys(result.metafile.inputs).includes("frontend/src/index.ts"));
  const listed = (nodeOnly as { file: string }[]).map((entry) => entry.file);
  assert.deepEqual(nodeOnlyLeaks(result.metafile, listed), []);
});
