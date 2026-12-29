// Runs the second net for decision 0005 over frontend/src and frontend/demo, and checks that
// every lint/*.grit rule is registered in biome.json.
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { scan, unlistedPlugins } from "./html-sinks-lib.mjs";
import { repoFiles } from "./test-layout.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const files = repoFiles(root).filter((f) => /^frontend\/(src|demo)\/.*\.ts$/.test(f));
let failed = 0;
for (const file of files) {
  for (const problem of scan(readFileSync(root + file, "utf8"), file)) {
    console.error(`check-html-sinks: ${file}:${problem.line}: ${problem.message}`);
    failed += 1;
  }
}
const grits = readdirSync(`${root}lint`)
  .filter((f) => f.endsWith(".grit"))
  .map((f) => `lint/${f}`);
for (const missing of unlistedPlugins(grits, readFileSync(`${root}biome.json`, "utf8"))) {
  console.error(`check-html-sinks: ${missing} is not listed in biome.json plugins`);
  failed += 1;
}
if (files.length === 0) {
  console.error("check-html-sinks: scanned zero files");
  failed += 1;
}
if (failed > 0) process.exit(1);
console.log(`check-html-sinks: ok (${files.length} files, ${grits.length} lint plugins)`);
