// Fails when frontend source uses JavaScript APIs or CSS features newer than the browser floor (decision 0008).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { scan } from "./floor-lib.mjs";
import { repoFiles } from "./test-layout.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const SCOPE = /^frontend\/(?:src|demo)\/.+\.(?:ts|css)$/;
const files = repoFiles(root)
  .filter((f) => SCOPE.test(f))
  .sort();

if (files.length === 0) {
  console.error(
    "check-floor: found zero files under frontend/src and frontend/demo, nothing was checked",
  );
  process.exit(1);
}

let problems = 0;
for (const file of files) {
  const kind = file.endsWith(".css") ? "css" : "ts";
  const text = readFileSync(join(root, file), "utf8");
  for (const hit of scan(text, kind)) {
    console.error(`${file}:${hit.line}: ${hit.message}`);
    problems += 1;
  }
}

if (problems > 0) {
  console.error(
    `check-floor: ${problems} problem(s); fix them or add a reason with "floor-ok: <fallback>"`,
  );
  process.exit(1);
}
console.log(`check-floor: ok (${files.length} files)`);
