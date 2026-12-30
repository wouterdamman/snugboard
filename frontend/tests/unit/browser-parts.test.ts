// The browser tests run in parts (.github/workflows/browser.yml). The required check must fail when
// any part does not succeed, and no part may be left out.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const workflow = readFileSync(`${ROOT}.github/workflows/browser.yml`, "utf8");
const at = workflow.indexOf("\n  chromium:\n");
const [parts, gate] = [workflow.slice(0, at), workflow.slice(at)];

test("the required check waits for every part and always reports", () => {
  assert.ok(at > 0);
  assert.match(gate, /^ {4}name: Browser \/ chromium$/m);
  assert.match(gate, /^ {4}needs: part$/m);
  assert.match(gate, /^ {4}if: always\(\)$/m);
  assert.match(gate, /RESULT: \$\{\{ needs\.part\.result \}\}/);
  assert.doesNotMatch(workflow, /continue-on-error/);
});

test("the required check is green only for success", () => {
  const command = /^ {10}(test .+)$/m.exec(gate)?.[1] ?? "";
  const passes = (result: string) => {
    try {
      execFileSync("bash", ["-c", command], { env: { RESULT: result } });
      return true;
    } catch {
      return false;
    }
  };
  assert.equal(passes("success"), true);
  for (const result of ["failure", "cancelled", "skipped", "", "success failure"]) {
    assert.equal(passes(result), false, result);
  }
});

test("the parts are 1 to n, and every one asks for its share of n", () => {
  const list = /^ {8}part: \[([\d, ]+)\]$/m.exec(parts)?.[1]?.split(",").map(Number) ?? [];
  assert.ok(list.length > 1);
  assert.deepEqual(
    list,
    list.map((_, i) => i + 1),
  );
  assert.match(parts, /PARTS: \$\{\{ strategy\.job-total \}\}/);
  assert.match(
    parts,
    /run: pnpm test:browser "--shard=\$PART\/\$PARTS" --grep-invert "the speed budget on a slowed-down browser"$/m,
  );
});

test("the speed test is left out of the parts by its own title, and runs once, alone", () => {
  const spec = readFileSync(new URL("../browser/speed.spec.ts", import.meta.url), "utf8");
  // One group holds every test of the file, so leaving out the group leaves out nothing else.
  assert.equal(
    spec.match(/^test\.describe\("the speed budget on a slowed-down browser"/gm)?.length,
    1,
  );
  assert.equal(spec.match(/^test\(/gm), null);
  const alone =
    /^ {6}- if: matrix\.part == 1 && steps\.changed\.outputs\.run == 'true'\n {8}run: pnpm test:browser speed\.spec\.ts --workers=1$/gm;
  assert.equal(parts.match(alone)?.length, 1);
});
