// Builds the panel into custom_components/snugboard/frontend/ (not committed).
// Same command locally and in CI: pnpm build. No timestamps, so the same commit
// gives the same bytes.

import { createHash } from "node:crypto";
import { copyFile, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import {
  FONT_LICENCES,
  FONT_OPTIONS,
  filesForPart,
  fillPlaceholder,
  PANEL_DIR,
  PANEL_META,
  PART_ENTRIES,
  PARTS_PLACEHOLDER,
  panelOptions,
  partFiles,
  shippedNames,
  startOptions,
  staticImports,
  tightStyles,
  WORD_ENTRIES,
} from "./build-lib.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const outdir = `${root}custom_components/snugboard/frontend`;

// Browser floor of decision 0008: Chrome and WebView 67, Edge 79, Firefox 98,
// Safari and iOS 15.4. esbuild cannot target Samsung Internet; a separate check
// covers the floor.
export const TARGETS = ["chrome67", "edge79", "firefox98", "safari15.4"];

// Clear earlier output, but keep dot files such as .gitkeep.
for (const name of await readdir(outdir)) {
  if (!name.startsWith(".")) await rm(`${outdir}/${name}`, { recursive: true, force: true });
}
const panel = await build(panelOptions({ entry: `${root}frontend/src/index.ts`, outdir }, TARGETS));
const start = await build(startOptions({ entry: `${root}frontend/src/start.ts`, outdir }));
Object.assign(panel.metafile.outputs, start.metafile.outputs);
Object.assign(panel.metafile.inputs, start.metafile.inputs);
// The panel asks for all the files of a part of the page at once (preloadFiles in
// frontend/src/app/preload.ts), so it never waits one round trip per level of imports. The list is
// filled in after the build; only the entry changes, and its name has no hash.
const panelEntryFile = `${outdir}/snugboard-panel.js`;
const panelText = await readFile(panelEntryFile, "utf8");
const panelFilled = fillPlaceholder(
  panelText,
  PARTS_PLACEHOLDER,
  partFiles(panel.metafile, "snugboard-panel.js"),
);
await writeFile(panelEntryFile, panelFilled);
// What is in which file, and the exact list of what ships (package.mjs, check-bundle.mjs,
// check-licenses.mjs, serve.mjs). The size is the one after the list was filled in.
for (const [path, output] of Object.entries(panel.metafile.outputs)) {
  if (path.endsWith("/snugboard-panel.js")) output.bytes = Buffer.byteLength(panelFilled);
}
for (const name of FONT_LICENCES) {
  const to = `font-${name}`;
  await copyFile(`${root}frontend/fonts/${name}`, `${outdir}/${to}`);
  const bytes = (await readFile(`${outdir}/${to}`)).length;
  panel.metafile.outputs[`${PANEL_DIR}/${to}`] = { bytes, inputs: {}, imports: [], exports: [] };
}
shippedNames(panel.metafile);
await mkdir(`${root}dist`, { recursive: true });
await writeFile(`${root}${PANEL_META}`, JSON.stringify(panel.metafile));

// The demo page for pnpm demo and the browser tests. It goes to dist/demo/ (ignored by git)
// and never into custom_components/. The entry is generated here so that no file in the
// repository exists only to call mountDemo.
const demoOut = `${root}dist/demo`;
const PLACEHOLDER = "@@card-files@@";
await rm(demoOut, { recursive: true, force: true });
const demo = await build({
  stdin: {
    contents:
      'import { mountDemo } from "./frontend/demo/main.ts";\n' +
      'const root = document.getElementById("root");\n' +
      "if (root) mountDemo(root, location.search);\n",
    resolveDir: root,
    sourcefile: "demo-entry.ts",
    loader: "ts",
  },
  // Code that only some views need (the cards, the history dialog) is a separate file that the
  // page fetches on demand. The entry keeps the name demo.js; the others are chunk-<hash>.js, and
  // the hash is of the content, so the same commit gives the same files.
  outdir: demoOut,
  entryNames: "demo",
  chunkNames: "chunk-[hash]",
  ...FONT_OPTIONS,
  splitting: true,
  bundle: true,
  format: "esm",
  platform: "browser",
  target: TARGETS,
  // Like the panel. The speed test loads this page, and the size of the files decides most of its
  // result: until 2026-12-29 the demo was not minified and the test loaded about 50 % too much.
  minify: true,
  sourcemap: false,
  legalComments: "none",
  metafile: true,
  plugins: [tightStyles],
  logLevel: "info",
  // A word that is replaced below by the files of the cards. A file name has a hash of its content
  // in it, so this cannot be a plain constant: the hash would change by it.
  define: {
    __SB_CARD_FILES__: JSON.stringify(PLACEHOLDER),
    __SB_PART_FILES__: JSON.stringify(PARTS_PLACEHOLDER),
  },
});
// Which files the first cards of the Cards view (the lamps) need besides the ones that the entry imports itself (the cards are the
// biggest and deepest of the files fetched on demand). The entry gets that list in the place of the
// word above, so that the page asks for all of them at once (preloadCardFiles in
// frontend/demo/root.ts). Only the entry changes, and it has no hash in its name.
const outputs = demo.metafile.outputs;
const entryOutput = Object.keys(outputs).find((path) => path.endsWith("/demo.js"));
const already = staticImports(outputs, entryOutput);
const cardFiles = [
  ...new Set(
    ["frontend/demo/cards-view.ts", PART_ENTRIES.lamps].flatMap((entry) =>
      filesForPart(demo.metafile, "demo.js", entry),
    ),
  ),
];
const entryFile = `${demoOut}/demo.js`;
const entryText = await readFile(entryFile, "utf8");
if (!entryText.includes(PLACEHOLDER))
  throw new Error("build: the entry of the demo lost its list of card files");
await writeFile(
  entryFile,
  fillPlaceholder(
    entryText.replace(PLACEHOLDER, cardFiles.join(",")),
    PARTS_PLACEHOLDER,
    partFiles(demo.metafile, "demo.js"),
  ),
);

// The page itself, with the files that the entry imports named in it. Without that a browser finds
// them only after the entry has arrived, one round trip later. The panel of the product is one
// file, so it never has that wait.
const page = await readFile(`${root}frontend/demo/index.html`, "utf8");
const HEAD_END = "</head>";
if (page.split(HEAD_END).length !== 2)
  throw new Error("build: the page of the demo has no single head");
const preloads = [...already]
  .filter((path) => path !== entryOutput)
  .map((path) => `<link rel="modulepreload" href="/${path.split("/").pop()}" />\n`);
// A page that opens on the Cards view (`?view=cards`) would ask for the card files only after the
// entry has arrived. This small first script reads the address and asks for them right away, with the
// words of the language, next to the entry. Importing only fetches and reads a file; the page imports it again when it draws.
// It gets a name like the other files, with a hash of its content, so the demo server knows it.
const wordFiles = WORD_ENTRIES.rest.map(
  (entry) => filesForPart(demo.metafile, "demo.js", entry).filter((f) => !cardFiles.includes(f))[0],
);
const firstText =
  `const query = new URLSearchParams(location.search);\n` +
  `const words = ${JSON.stringify(wordFiles)}[query.get("lang") === "nl" ? 1 : 0];\n` +
  `if (query.get("view") === "cards")\n` +
  `  for (const name of [words, ...${JSON.stringify(cardFiles)}]) import("./" + name).catch(() => undefined);\n`;
const firstHash = createHash("sha256").update(firstText).digest("hex").slice(0, 8).toUpperCase();
await writeFile(`${demoOut}/chunk-${firstHash}.js`, firstText);
const first = `<script type="module" src="/chunk-${firstHash}.js"></script>\n`;
await writeFile(
  `${demoOut}/demo.html`,
  page.replace(HEAD_END, () => preloads.join("") + first + HEAD_END),
);

// What is in which file, for the size check (check-bundle.mjs). Next to the demo, never served.
await writeFile(`${root}dist/demo-meta.json`, JSON.stringify(demo.metafile));
