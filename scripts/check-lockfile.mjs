// Checks the root pnpm-lock.yaml and uv.lock with check-lockfile-lib.mjs. Exits 1 on any problem.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { checkPnpmLock, checkUvLock } from "./check-lockfile-lib.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const locks = [
  ["pnpm-lock.yaml", checkPnpmLock],
  ["uv.lock", checkUvLock],
];

let failed = 0;
for (const [name, check] of locks) {
  let text;
  try {
    text = readFileSync(root + name, "utf8");
  } catch {
    console.error(`check-lockfile: ${name} is missing`);
    failed += 1;
    continue;
  }
  for (const problem of check(text)) {
    console.error(`check-lockfile: ${name}:${problem.line}: [${problem.rule}] ${problem.message}`);
    failed += 1;
  }
}
if (failed > 0) process.exit(1);
console.log(`check-lockfile: ok (${locks.map(([name]) => name).join(", ")})`);
