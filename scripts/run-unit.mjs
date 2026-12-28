// Runs every unit test found by the shared definition with `node --test`.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { repoFiles, unitFiles } from "./test-layout.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const files = unitFiles(repoFiles(root));
if (files.length === 0) {
  console.error(
    "run-unit: no unit tests found in frontend/tests/unit/. A runner with zero tests is an error.",
  );
  process.exit(1);
}
const result = spawnSync(process.execPath, ["--test", ...files], { cwd: root, stdio: "inherit" });
process.exit(result.status ?? 1);
