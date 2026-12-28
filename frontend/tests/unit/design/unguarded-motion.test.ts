import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { findUnguardedMotion, listMotionFiles } from "./scan-motion.ts";

const FILE = "planted.ts";

test("planted unguarded transition, animation and keyframes are reported", () => {
  const transition = findUnguardedMotion(
    "static styles = css`a { transition: opacity 1s; }`;",
    FILE,
  );
  assert.equal(transition.length, 1, JSON.stringify(transition));
  const animation = findUnguardedMotion("static styles = css`a { animation: x 1s; }`;", FILE);
  assert.equal(animation.length, 1, JSON.stringify(animation));
  const keyframes = findUnguardedMotion(
    "static styles = css`@keyframes x { from { opacity: 0 } }`;",
    FILE,
  );
  assert.equal(keyframes.length, 1, JSON.stringify(keyframes));
});

test("the same motion inside the no-preference guard is not reported", () => {
  const guarded = findUnguardedMotion(
    "css`@media (prefers-reduced-motion: no-preference) { a { transition: opacity 1s; } }`",
    FILE,
  );
  assert.deepEqual(guarded, []);
  const guardedKeyframes = findUnguardedMotion(
    "css`@media (prefers-reduced-motion: no-preference) { @keyframes x { from { opacity: 0 } } }`",
    FILE,
  );
  assert.deepEqual(guardedKeyframes, []);
});

test("motion inside motionOnly(css`...`) is not reported", () => {
  const wrapped = findUnguardedMotion("motionOnly(css`a { transition: none; }`)", FILE);
  assert.deepEqual(wrapped, []);
  const multiline = findUnguardedMotion(
    "const s = motionOnly(\n  css`\n    a { animation: x 1s; }\n  `,\n);",
    FILE,
  );
  assert.deepEqual(multiline, []);
});

test("a comment that mentions transition is not reported", () => {
  const cssComment = findUnguardedMotion("css`/* transition: none */ a { color: red; }`", FILE);
  assert.deepEqual(cssComment, []);
  const lineComment = findUnguardedMotion(
    "css`\n  // transition: none\n  a { color: red; }\n`",
    FILE,
  );
  assert.deepEqual(lineComment, []);
  const outside = findUnguardedMotion("// transition: none\nconst x = 1;", FILE);
  assert.deepEqual(outside, []);
});

test("reduce is not a guard: motion under prefers-reduced-motion: reduce is reported", () => {
  const reduce = findUnguardedMotion(
    "css`@media (prefers-reduced-motion: reduce) { a { transition: none } }`",
    FILE,
  );
  assert.equal(reduce.length, 1, JSON.stringify(reduce));
});

test("findings carry the file and the line of the motion property", () => {
  const source =
    "const a = 1;\nstatic styles = css`\n  a { color: red; }\n  b { transition: none; }\n`;";
  const [finding] = findUnguardedMotion(source, FILE);
  assert.equal(finding?.file, FILE);
  assert.equal(finding?.line, 4);
  assert.equal(finding?.text, "b { transition: none; }");
});

test("every source file under frontend/src has no unguarded motion", () => {
  const root = fileURLToPath(new URL("../../../../", import.meta.url));
  const files = listMotionFiles(root);
  assert.ok(files.length > 0, "no source files found");
  const findings = files.flatMap((file) =>
    findUnguardedMotion(readFileSync(join(root, file), "utf8"), file),
  );
  const report = findings.map((f) => `${f.file}:${f.line}: ${f.text}`).join("\n");
  assert.equal(findings.length, 0, `unguarded motion found:\n${report}`);
});
