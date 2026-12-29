// Builds the panel into custom_components/snugboard/frontend/ (not committed).
// Same command locally and in CI: pnpm build. No timestamps, so the same commit
// gives the same bytes.

import { createHash } from "node:crypto";
import { readdir, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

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
await build({
  entryPoints: { "snugboard-panel": `${root}frontend/src/index.ts` },
  outdir,
  bundle: true,
  format: "esm",
  platform: "browser",
  target: TARGETS,
  minify: true,
  sourcemap: false,
  // Licence notices of bundled libraries go to a separate file next to the bundle.
  legalComments: "external",
  logLevel: "info",
});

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
  logLevel: "info",
  // A word that is replaced below by the files of the cards. A file name has a hash of its content
  // in it, so this cannot be a plain constant: the hash would change by it.
  define: { __SB_CARD_FILES__: JSON.stringify(PLACEHOLDER) },
});
// Which files the cards need besides the ones that the entry imports itself (the cards are the
// biggest and deepest of the files fetched on demand). The entry gets that list in the place of the
// word above, so that the page asks for all of them at once (preloadCardFiles in
// frontend/demo/root.ts). Only the entry changes, and it has no hash in its name.
const outputs = demo.metafile.outputs;
const staticImports = (path, seen = new Set()) => {
  if (seen.has(path)) return seen;
  seen.add(path);
  for (const i of outputs[path].imports)
    if (i.kind === "import-statement") staticImports(i.path, seen);
  return seen;
};
const entryOutput = Object.keys(outputs).find((path) => path.endsWith("/demo.js"));
const cardsOutput = Object.keys(outputs).find(
  (path) => outputs[path].entryPoint === "frontend/demo/cards-view.ts",
);
const already = staticImports(entryOutput);
const cardFiles = cardsOutput
  ? [...staticImports(cardsOutput)]
      .filter((path) => !already.has(path))
      .map((p) => p.split("/").pop())
  : [];
const entryFile = `${demoOut}/demo.js`;
const entryText = await readFile(entryFile, "utf8");
if (!entryText.includes(PLACEHOLDER))
  throw new Error("build: the entry of the demo lost its list of card files");
await writeFile(entryFile, entryText.replace(PLACEHOLDER, cardFiles.join(",")));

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
// entry has arrived. This small first script reads the address and asks for them right away, next
// to the entry. Importing only fetches and reads a file; the page imports it again when it draws.
// It gets a name like the other files, with a hash of its content, so the demo server knows it.
const firstText =
  `if (new URLSearchParams(location.search).get("view") === "cards")\n` +
  `  for (const name of ${JSON.stringify(cardFiles)}) import("./" + name).catch(() => undefined);\n`;
const firstHash = createHash("sha256").update(firstText).digest("hex").slice(0, 8).toUpperCase();
await writeFile(`${demoOut}/chunk-${firstHash}.js`, firstText);
const first = `<script type="module" src="/chunk-${firstHash}.js"></script>\n`;
await writeFile(
  `${demoOut}/demo.html`,
  page.replace(HEAD_END, () => preloads.join("") + first + HEAD_END),
);

// What is in which file, for the size check (check-bundle.mjs). Next to the demo, never served.
await writeFile(`${root}dist/demo-meta.json`, JSON.stringify(demo.metafile));
