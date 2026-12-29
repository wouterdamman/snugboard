// The history pop-up has no way to call a service (contract 1.4 to 1.7, section 6): this test reads
// the source of every file in its folder. It also checks that a picture is never built from text.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const DIR = fileURLToPath(new URL("../../../src/cards/history/", import.meta.url));
const FILES = readdirSync(DIR).filter((f) => f.endsWith(".ts"));

/** The code of a file without comments, so that a word in a comment is not a use. */
export function code(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

/** Everything in `text` that touches the source: `source.x`, `this.source?.x`. */
export function sourceMembers(text: string): string[] {
  return Array.from(text.matchAll(/\bsource\s*\??\s*\.\s*([A-Za-z_$][\w$]*)/g), (m) => m[1] ?? "");
}

test("the folder has the files that the test must read", () => {
  assert.ok(FILES.includes("history-dialog.ts"));
  assert.ok(FILES.length >= 6, FILES.join(", "));
});

// `serverNow` is the time of Home Assistant: it reads a number and cannot call anything.
test("no file of the history can call a service: only `source.history` and `source.serverNow` are read", () => {
  for (const file of FILES) {
    const text = code(readFileSync(DIR + file, "utf8"));
    assert.deepEqual(
      sourceMembers(text).filter((member) => member !== "history" && member !== "serverNow"),
      [],
      `${file} uses the source for more than history`,
    );
    assert.doesNotMatch(
      text,
      /\.call\s*\(|\.callService\b|\.callWS\b|\bcallApi\b|\.sendMessage\b/,
      file,
    );
    assert.doesNotMatch(
      text,
      /from "\.\.\/base\/(?:action|deliberate)[\w-]*\.ts"|home\/deliberate\.ts|\bstartAction\b|\brunAction\b|\bcreateDeliberateIntent\b|\bActionRequest\b|\bDeliberateIntent\b/,
      file,
    );
    assert.doesNotMatch(text, /\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|EventSource/, file);
  }
});

test("the finder sees a planted call, so the proof above means something", () => {
  assert.deepEqual(sourceMembers("await this.source.call({ entityId });"), ["call"]);
  assert.deepEqual(sourceMembers("this.source?.history(request)"), ["history"]);
  assert.equal(
    sourceMembers("// source.call() is only mentioned here\nsource . call(x)").length,
    2,
  );
  assert.deepEqual(sourceMembers(code("// source.call() is only mentioned here")), []);
});

test("nothing in the folder sets markup, style or a link from a value", () => {
  for (const file of FILES) {
    const text = code(readFileSync(DIR + file, "utf8"));
    assert.doesNotMatch(
      text,
      /\.innerHTML|\.outerHTML|insertAdjacentHTML|\.cssText|\.style\b|\.href\s*=|\.src\s*=|unsafeCSS|unsafeHTML|unsafeSVG|\bsetAttribute\(|\bstyle\s*=|\bhref\s*=|\bsrc\s*=|innerText/,
      file,
    );
  }
});

test("a picture takes only numbers: every binding in an SVG template is a number or one of our words", () => {
  const graph = code(readFileSync(`${DIR}graph.ts`, "utf8"));
  const bindings = Array.from(graph.matchAll(/\$\{([^}]*)\}/g), (m) => (m[1] ?? "").trim());
  for (const binding of bindings) {
    assert.match(
      binding,
      /^(?:fixed\(|pathOf\(|LINE_|BAR_|PAD|piece\.tone|lineParts\.map|row\.pieces\.map|part\.length|part\.map|svg``|\w+\.length|i === 0)|^$/,
      `unexpected binding ${binding}`,
    );
  }
  assert.doesNotMatch(
    graph,
    /unit|name|\.value\b|label/,
    "no text of the house reaches the picture",
  );
});
