// Guard for Python tests, the same idea as check-tests.mjs: a test file outside tests/
// or zero collected tests turns the check red.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { repoFiles } from "./test-layout.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const PY_TEST_RE = /(?:^|\/)(?:test_[^/]*|[^/]*_test)\.py$/;
let failed = 0;

for (const file of repoFiles(root)) {
  if (PY_TEST_RE.test(file) && !file.startsWith("tests/")) {
    console.error(`check-py-tests: ${file} looks like a test but pytest only collects tests/`);
    failed += 1;
  }
}

const collect = spawnSync("uv", ["run", "pytest", "--collect-only", "-q"], {
  cwd: root,
  encoding: "utf8",
});
const match = /(\d+) tests? collected/.exec(collect.stdout);
const count = match ? Number(match[1]) : 0;
if (collect.status !== 0 || count === 0) {
  console.error(`check-py-tests: pytest collected ${count} tests (exit ${collect.status})`);
  console.error(collect.stdout + collect.stderr);
  failed += 1;
}
if (failed > 0) process.exit(1);
console.log(`check-py-tests: ok (${count} tests collected, none outside tests/)`);
