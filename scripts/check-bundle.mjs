#!/usr/bin/env node
// Builds the panel (pnpm build) and checks the built files that ship: the bundle and its
// licence file, and the size of the first load. Usage: node scripts/check-bundle.mjs [--no-build]
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  EDIT_ENTRY,
  EDIT_PAGES,
  filesForPart,
  folderProblems,
  PANEL_FILE,
  PANEL_META,
  PART_ENTRIES,
  REST_ENTRY,
  shippedNames,
  WORD_ENTRIES,
} from "./build-lib.mjs";
import { fileProblems } from "./bundle-check-lib.mjs";
import { firstLoad, LIMITS, onDemandBytes, sizeProblems, wordBytes } from "./first-load-lib.mjs";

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
    .flatMap((name) => fileProblems(name, readFileSync(join(dir, name)))),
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
const words = wordBytes(panelMeta, WORD_ENTRIES.rest);
const restBytes = bytesOf(restFiles) + words;
if (words === 0 || restBytes === words || restBytes > LIMITS.restFileBytes)
  problems.push(`the other pages are ${restBytes} bytes, the limit is ${LIMITS.restFileBytes}`);
const allBytes =
  words +
  bytesOf([
    ...new Set(
      Object.entries(PART_ENTRIES)
        // The modules of Home are no card: the page "Extras" counts them. The remote of a TV and the pages of the speakers and of energy are below.
        .filter(([name]) => !/^(energy|extras|group|remote|speakers)$/.test(name))
        .flatMap(([, entry]) => filesForPart(panelMeta, PANEL_FILE, entry)),
    ),
  ]);
if (allBytes <= restBytes || allBytes > LIMITS.allFileBytes)
  problems.push(
    `the other pages with every card are ${allBytes} bytes, the limit is ${LIMITS.allFileBytes}`,
  );
const remoteBytes = bytesOf(
  filesForPart(panelMeta, PANEL_FILE, PART_ENTRIES.remote).filter(
    (name) => !restFiles.includes(name),
  ),
);
if (remoteBytes === 0 || remoteBytes > LIMITS.remoteBytes)
  problems.push(`the remote of a TV is ${remoteBytes} bytes, the limit is ${LIMITS.remoteBytes}`);
const energyBytes = bytesOf(
  filesForPart(panelMeta, PANEL_FILE, PART_ENTRIES.energy).filter(
    (name) => !restFiles.includes(name),
  ),
);
if (energyBytes === 0 || energyBytes > LIMITS.energyBytes)
  problems.push(`the Energy page is ${energyBytes} bytes, the limit is ${LIMITS.energyBytes}`);
// A tablet on the wall at rest. Home with modules is there already, or comes with it.
const atHome = filesForPart(panelMeta, PANEL_FILE, PART_ENTRIES.extras);
const wallBytes = bytesOf(
  filesForPart(panelMeta, PANEL_FILE, "frontend/src/app/at-rest.ts").filter(
    (name) => !restFiles.includes(name) && !atHome.includes(name),
  ),
);
if (wallBytes === 0 || wallBytes > LIMITS.wallBytes)
  problems.push(`a tablet at rest is ${wallBytes} bytes, the limit is ${LIMITS.wallBytes}`);
const speakerBytes = bytesOf(
  filesForPart(panelMeta, PANEL_FILE, PART_ENTRIES.speakers).filter(
    (name) => !restFiles.includes(name),
  ),
);
if (speakerBytes === 0 || speakerBytes > LIMITS.speakerBytes)
  problems.push(`the Media page is ${speakerBytes} bytes, the limit is ${LIMITS.speakerBytes}`);
// What Home fetches more than the card of a speaker, when that one can play along with others.
const mediaFiles = filesForPart(panelMeta, PANEL_FILE, PART_ENTRIES.media);
const groupBytes = bytesOf(
  filesForPart(panelMeta, PANEL_FILE, PART_ENTRIES.group).filter(
    (name) => !restFiles.includes(name) && !mediaFiles.includes(name),
  ),
);
if (groupBytes === 0 || groupBytes > LIMITS.groupBytes)
  problems.push(`the slider of a group is ${groupBytes} bytes, the limit is ${LIMITS.groupBytes}`);
const editWords = wordBytes(panelMeta, WORD_ENTRIES.edit);
const editFiles = filesForPart(panelMeta, PANEL_FILE, EDIT_ENTRY).filter(
  (name) => !restFiles.includes(name),
);
const editBytes = editWords + bytesOf(editFiles);
if (editWords === 0 || editBytes === editWords || editBytes > LIMITS.editFileBytes)
  problems.push(`the edit mode is ${editBytes} bytes, the limit is ${LIMITS.editFileBytes}`);
const editPages = Object.entries(EDIT_PAGES).map(([name, page]) => {
  const pageWords = wordBytes(panelMeta, page.words);
  const code = bytesOf(
    filesForPart(panelMeta, PANEL_FILE, page.entry).filter(
      (file) => !restFiles.includes(file) && !editFiles.includes(file),
    ),
  );
  const limit = LIMITS.editPageBytes[name];
  if ((pageWords === 0 && page.words.length > 0) || code === 0 || pageWords + code > limit)
    problems.push(`the edit page ${name} is ${pageWords + code} bytes, the limit is ${limit}`);
  return `${name} ${pageWords + code} of ${limit}`;
});
const gearFiles = filesForPart(panelMeta, PANEL_FILE, EDIT_PAGES.gear.entry);
const wallChoiceBytes = bytesOf(
  filesForPart(panelMeta, PANEL_FILE, "frontend/src/edit/rest-part.ts").filter(
    (name) => ![...restFiles, ...editFiles, ...gearFiles].includes(name),
  ),
);
if (wallChoiceBytes === 0 || wallChoiceBytes > LIMITS.wallChoiceBytes)
  problems.push(
    `the choices for a tablet at rest are ${wallChoiceBytes} bytes, the limit is ${LIMITS.wallChoiceBytes}`,
  );
// Many small files cost a slow line more than a few bigger ones (frontend/src/app/shared.ts).
if (panelLoad.files > LIMITS.firstFiles)
  problems.push(`the first load is ${panelLoad.files} files, the limit is ${LIMITS.firstFiles}`);
// The words of the language are one more.
if (restFiles.length + 1 > LIMITS.restFiles)
  problems.push(
    `the other pages are ${restFiles.length + 1} files, the limit is ${LIMITS.restFiles}: ` +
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
    `with every card ${allBytes} of ${LIMITS.allFileBytes}, a remote ${remoteBytes} of ${LIMITS.remoteBytes}, the Media page ${speakerBytes} of ${LIMITS.speakerBytes}, the Energy page ${energyBytes} of ${LIMITS.energyBytes}, a tablet at rest ${wallBytes} of ${LIMITS.wallBytes} and its choices ${wallChoiceBytes} of ${LIMITS.wallChoiceBytes}, the slider of a group ${groupBytes} of ${LIMITS.groupBytes}; edit mode ${editBytes} of ${LIMITS.editFileBytes}, ` +
    `its pages: ${editPages.join(", ")}; ` +
    `fetched on demand: Cards view ${fetched.cards} of ${LIMITS.cardFileBytes} bytes, ` +
    `history dialog ${fetched.history} of ${LIMITS.historyFileBytes} bytes`,
);
