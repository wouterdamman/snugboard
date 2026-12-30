#!/usr/bin/env node
// Builds the panel (pnpm build) and checks the built files that ship: the bundle and its
// licence file, and the size of the first load. Usage: node scripts/check-bundle.mjs [--no-build]
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  EDIT_ENTRY,
  filesForPart,
  folderProblems,
  PANEL_FILE,
  PANEL_META,
  PART_ENTRIES,
  REST_ENTRY,
  shippedNames,
} from "./build-lib.mjs";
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
// The files of the build are the ones in the metafile of the build, nothing else: a file in the
// folder that the build did not make, or a file of the build that is missing, is a problem.
const panelMeta = JSON.parse(readFileSync(join(root, PANEL_META), "utf8"));
const files = shippedNames(panelMeta);
const problems = folderProblems(readdirSync(dir), files);
problems.push(
  ...files
    .filter((name) => !problems.some((p) => p.startsWith(`${name} `)))
    .flatMap((name) => bundleProblems(name, readFileSync(join(dir, name), "utf8"))),
);
// What the panel loads before it can draw: the file and what it imports with a plain import.
// With one file that is the size of the file, as before.
const panelLoad = firstLoad(panelMeta, PANEL_FILE);
const panelBytes = panelLoad.total;
const meta = JSON.parse(readFileSync(join(root, "dist/demo-meta.json"), "utf8"));
const load = firstLoad(meta, "demo.js");
const fetched = onDemandBytes(meta, "demo.js");
problems.push(...sizeProblems(panelBytes, load, fetched));
const bytesOf = (names) =>
  names.reduce((sum, name) => sum + readFileSync(join(dir, name)).length, 0);
const restFiles = filesForPart(panelMeta, PANEL_FILE, REST_ENTRY);
const restBytes = bytesOf(restFiles);
if (restBytes === 0 || restBytes > LIMITS.restFileBytes)
  problems.push(`the other pages are ${restBytes} bytes, the limit is ${LIMITS.restFileBytes}`);
const allBytes = bytesOf([
  ...new Set(
    Object.values(PART_ENTRIES).flatMap((entry) => filesForPart(panelMeta, PANEL_FILE, entry)),
  ),
]);
if (allBytes <= restBytes || allBytes > LIMITS.allFileBytes)
  problems.push(
    `the other pages with every card are ${allBytes} bytes, the limit is ${LIMITS.allFileBytes}`,
  );
const editBytes = bytesOf(
  filesForPart(panelMeta, PANEL_FILE, EDIT_ENTRY).filter((name) => !restFiles.includes(name)),
);
if (editBytes === 0 || editBytes > LIMITS.editFileBytes)
  problems.push(`the edit mode is ${editBytes} bytes, the limit is ${LIMITS.editFileBytes}`);
// Many small files cost a slow line more than a few bigger ones (frontend/src/app/shared.ts).
if (panelLoad.files > LIMITS.firstFiles)
  problems.push(`the first load is ${panelLoad.files} files, the limit is ${LIMITS.firstFiles}`);
if (restFiles.length > LIMITS.restFiles)
  problems.push(
    `the other pages are ${restFiles.length} files, the limit is ${LIMITS.restFiles}: ` +
      "a file that they share is missing in frontend/src/app/shared.ts",
  );
for (const p of problems) console.error(`check-bundle: ${p}`);
if (problems.length > 0) process.exit(1);
console.log(`check-bundle: ok (${files.length} files: ${files.join(", ")})`);
console.log(
  `check-bundle: panel ${panelBytes} of ${LIMITS.panelBytes} bytes; first load of the demo page ` +
    `${load.total} bytes in ${load.files} files: our code ${load.product} of ${LIMITS.productBytes}, ` +
    `libraries ${load.libraries}, demo houses and services ${load.demo}`,
);
console.log(
  `check-bundle: the other pages of the panel ${restBytes} of ${LIMITS.restFileBytes} bytes, ` +
    `with every card ${allBytes} of ${LIMITS.allFileBytes}; edit mode ${editBytes} of ${LIMITS.editFileBytes}; ` +
    `fetched on demand: Cards view ${fetched.cards} of ${LIMITS.cardFileBytes} bytes, ` +
    `history dialog ${fetched.history} of ${LIMITS.historyFileBytes} bytes`,
);
