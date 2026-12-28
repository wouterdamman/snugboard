// Fails when frontend source uses JavaScript APIs or CSS features newer than the browser floor (decision 0008).
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { declaredNamesIn, nodeOnlyProblems, scan } from "./floor-lib.mjs";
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

// Node-only files are listed with a reason in floor-node-only.json and are not checked.
const nodeOnly = JSON.parse(readFileSync(join(root, "scripts/floor-node-only.json"), "utf8"));
const listProblems = nodeOnlyProblems(nodeOnly);
for (const entry of nodeOnly) {
  if (!files.includes(entry.file) || !existsSync(join(root, entry.file))) {
    listProblems.push(`${entry.file} is listed but is not a scanned file`);
  }
}
if (listProblems.length > 0) {
  for (const problem of listProblems)
    console.error(`check-floor: floor-node-only.json: ${problem}`);
  process.exit(1);
}
const nodeOnlyFiles = new Set(nodeOnly.map((entry) => entry.file));

const texts = new Map(files.map((file) => [file, readFileSync(join(root, file), "utf8")]));

// Member names declared anywhere in our files: a read of such a name is not reported.
const declaredMembers = new Set();
for (const [file, text] of texts) {
  if (file.endsWith(".ts")) for (const name of declaredNamesIn(text)) declaredMembers.add(name);
}

let problems = 0;
for (const file of files) {
  if (nodeOnlyFiles.has(file)) continue;
  const kind = file.endsWith(".css") ? "css" : "ts";
  for (const hit of scan(texts.get(file), kind, undefined, { declaredMembers })) {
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
console.log(
  `check-floor: ok (${files.length - nodeOnlyFiles.size} files, ${nodeOnlyFiles.size} node-only skipped)`,
);
