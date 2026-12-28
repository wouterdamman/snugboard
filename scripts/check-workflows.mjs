// Checks every workflow in .github/workflows (or the directory given as an argument) with
// check-workflows-lib.mjs. Exits 1 on any problem. No workflow files is not an error.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkWorkflow } from "./check-workflows-lib.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const dir = process.argv[2] ?? join(root, ".github", "workflows");
let names = [];
try {
  names = readdirSync(dir).filter((f) => /\.ya?ml$/.test(f));
} catch {
  names = [];
}
if (names.length === 0) {
  console.log(`check-workflows: no workflow files in ${dir}, nothing to check`);
  process.exit(0);
}

let failed = 0;
for (const name of names.sort()) {
  const shown = join(dir, name);
  for (const problem of checkWorkflow(shown, readFileSync(join(dir, name), "utf8"))) {
    console.error(
      `check-workflows: ${problem.file}:${problem.line}: [${problem.rule}] ${problem.message}`,
    );
    failed += 1;
  }
}
if (failed > 0) process.exit(1);
console.log(`check-workflows: ok (${names.length} workflow files)`);
