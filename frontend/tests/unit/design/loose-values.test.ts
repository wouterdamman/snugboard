import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { listScannedFiles, scanLooseValues } from "./scan-loose-values.ts";

const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));

const css = (body: string) => `const style = css\`${body}\`;`;

const MUST_FIND: readonly string[] = [
  css("color: #ff0000;"),
  css("color: rgb(1, 2, 3);"),
  css("padding: 13px;"),
  css("margin: 1.5em;"),
  css("border: 1px solid var(--sb-line);"),
  'const colour = "#00ff00";',
];

const MUST_NOT_FIND: readonly string[] = [
  css("padding: var(--sb-space-3);"),
  css("margin: 0;"),
  css("color: var(--sb-text-primary);"),
  "/* #fff */\nconst a = 1;",
  "// color: #fff\nconst b = 2;",
  css("height: calc(var(--sb-height-control) * 2);"),
];

test("planted loose values are reported", () => {
  for (const source of MUST_FIND) {
    const findings = scanLooseValues(source, "planted.ts");
    assert.ok(findings.length > 0, `expected a finding in: ${source}`);
  }
});

test("tokens, zero, comments and calc over tokens are not reported", () => {
  for (const source of MUST_NOT_FIND) {
    const findings = scanLooseValues(source, "planted.ts");
    assert.deepEqual(findings, [], `unexpected finding in: ${source}`);
  }
});

test("findings keep the line number of the value", () => {
  const source = "const a = 1;\n\nconst style = css`\n  padding: 13px;\n`;";
  const [finding] = scanLooseValues(source, "planted.ts");
  assert.equal(finding?.line, 4);
  assert.equal(finding?.file, "planted.ts");
});

test("the real source has no loose values and the scan covers panel.ts and index.ts", () => {
  const files = listScannedFiles(ROOT);
  assert.ok(files.includes("frontend/src/panel.ts"), "panel.ts must be scanned");
  assert.ok(files.includes("frontend/src/index.ts"), "index.ts must be scanned");
  assert.ok(
    files.every((file) => !file.startsWith("frontend/src/design/")),
    "frontend/src/design/ must not be scanned",
  );

  const findings = files.flatMap((file) =>
    scanLooseValues(readFileSync(join(ROOT, file), "utf8"), file),
  );
  const where = findings.map((f) => `${f.file}:${f.line} ${f.reason} (${f.text})`).join("\n");
  assert.deepEqual(findings, [], `loose values found:\n${where}`);
});

test("a planted value in panel.ts is caught", () => {
  const panel = readFileSync(join(ROOT, "frontend/src/panel.ts"), "utf8");
  const planted = `${panel}\nconst x = css\`color: #123456;\`;\n`;
  const findings = scanLooseValues(planted, "frontend/src/panel.ts");
  assert.ok(findings.length > 0, "a planted colour in panel.ts must be reported");
});
