// Guard: fails when a test file exists that no runner picks up, or a runner has no tests.
// Unit tests: frontend/tests/unit/**/*.test.ts. Browser tests: frontend/tests/browser/**/*.spec.ts.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  BROWSER_RE,
  browserFiles,
  findGuardBypasses,
  LOOKS_LIKE_TEST_RE,
  repoFiles,
  UNIT_RE,
  unitFiles,
} from "./test-layout.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const files = repoFiles(root);
let failed = 0;

for (const file of files) {
  if (LOOKS_LIKE_TEST_RE.test(file) && !UNIT_RE.test(file) && !BROWSER_RE.test(file)) {
    console.error(`check-tests: ${file} looks like a test but no runner picks it up`);
    console.error(
      "  unit tests go in frontend/tests/unit/**/*.test.ts, browser tests in frontend/tests/browser/**/*.spec.ts",
    );
    failed += 1;
  }
}
for (const problem of findGuardBypasses(files, (file) => readFileSync(root + file, "utf8"))) {
  console.error(`check-tests: ${problem}`);
  failed += 1;
}
for (const [name, list] of [
  ["unit", unitFiles(files)],
  ["browser", browserFiles(files)],
]) {
  if (list.length === 0) {
    console.error(`check-tests: the ${name} runner finds zero tests`);
    failed += 1;
  }
}
if (failed > 0) process.exit(1);
console.log(
  `check-tests: ok (${unitFiles(files).length} unit files, ${browserFiles(files).length} browser files, none orphaned)`,
);
