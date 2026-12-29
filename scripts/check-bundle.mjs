#!/usr/bin/env node
// Builds the panel (pnpm build) and checks the built files that ship: the bundle and its
// licence file, and the size of the first load. Usage: node scripts/check-bundle.mjs [--no-build]
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { bundleProblems } from "./bundle-check-lib.mjs";
import { firstLoad, LIMITS, onDemandBytes, sizeProblems } from "./first-load-lib.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
if (!process.argv.includes("--no-build")) {
  const built = spawnSync(process.execPath, [join(root, "scripts/build.mjs")], { stdio: "ignore" });
  if (built.status !== 0) {
    console.error("check-bundle: the build failed");
    process.exit(2);
  }
}
const dir = join(root, "custom_components/snugboard/frontend");
const files = ["snugboard-panel.js", "snugboard-panel.js.LEGAL.txt"];
const problems = files.flatMap((name) =>
  bundleProblems(name, readFileSync(join(dir, name), "utf8")),
);
const panelBytes = readFileSync(join(dir, files[0])).length;
const meta = JSON.parse(readFileSync(join(root, "dist/demo-meta.json"), "utf8"));
const load = firstLoad(meta, "demo.js");
const fetched = onDemandBytes(meta, "demo.js");
problems.push(...sizeProblems(panelBytes, load, fetched));
for (const p of problems) console.error(`check-bundle: ${p}`);
if (problems.length > 0) process.exit(1);
console.log(`check-bundle: ok (${files.join(", ")})`);
console.log(
  `check-bundle: panel ${panelBytes} of ${LIMITS.panelBytes} bytes; first load of the demo page ` +
    `${load.total} bytes in ${load.files} files: our code ${load.product} of ${LIMITS.productBytes}, ` +
    `libraries ${load.libraries}, demo houses and services ${load.demo}`,
);
console.log(
  `check-bundle: fetched on demand: Cards view ${fetched.cards} of ${LIMITS.cardFileBytes} bytes, ` +
    `history dialog ${fetched.history} of ${LIMITS.historyFileBytes} bytes`,
);
