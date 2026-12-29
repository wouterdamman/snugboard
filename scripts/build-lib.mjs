// The decisions of the build that tests can reach without running the whole build: which files the
// build makes, which of them a part of the page needs at once, and the checks that the shipped
// folder holds exactly those files. Used by build.mjs, package.mjs, check-bundle.mjs,
// check-licenses.mjs and serve.mjs, so every one of them reads the same list.
//
// The list comes from the esbuild metafile of the panel build (dist/panel-meta.json, never inside
// the component folder), not from a pattern over the folder.

import { readFile } from "node:fs/promises";

export const PANEL_FILE = "snugboard-panel.js";
/** Where the build writes the metafile of the panel. Relative to the root of the repository. */
export const PANEL_META = "dist/panel-meta.json";
/** The folder that the panel is built into, relative to the root of the repository. */
export const PANEL_DIR = "custom_components/snugboard/frontend";
/** The code that the pages need besides the first load (contract 1.9, section 1). */
export const REST_ENTRY = "frontend/src/app/rest.ts";
/** Replaced after the build by the file names that the rest needs. See `fillPlaceholder`. */
export const REST_PLACEHOLDER = "@@rest-files@@";

/** A file made by the build, by its name: the panel, a chunk (eight capitals or digits), or a licence file of one. */
export const SHIPPED_NAME = /^(?:snugboard-panel|chunk-[A-Z0-9]{8})\.js(?:\.LEGAL\.txt)?$/;
export const CHUNK_NAME = /^chunk-[A-Z0-9]{8}\.js$/;

const baseName = (path) => path.split("/").pop() ?? "";

/**
 * The names of the files that the build made, from its metafile. Throws when the metafile holds a
 * file of another shape or has no panel: a build that does something unexpected is not shipped.
 * @param {{ outputs: Record<string, unknown> }} meta
 * @returns {string[]} sorted, without folders
 */
export function shippedNames(meta) {
  const names = Object.keys(meta?.outputs ?? {}).map(baseName);
  for (const name of names) {
    if (!SHIPPED_NAME.test(name))
      throw new Error(`the build made a file of an unknown shape: ${name}`);
  }
  if (!names.includes(PANEL_FILE)) throw new Error(`the build made no ${PANEL_FILE}`);
  if (new Set(names).size !== names.length) throw new Error("the build made two files of one name");
  return names.sort();
}

/** The file and everything that it imports with a plain `import`, as paths of the metafile. */
export function staticImports(outputs, start) {
  const seen = new Set();
  const todo = [start];
  while (todo.length > 0) {
    const path = todo.pop();
    if (seen.has(path)) continue;
    seen.add(path);
    for (const i of outputs[path].imports) if (i.kind === "import-statement") todo.push(i.path);
  }
  return seen;
}

/**
 * The files that an on demand part needs, which the first load has not fetched: the file that
 * starts at `entryPoint` and what it imports, minus what `entryName` (the file of the first load)
 * imports. No part in the build means no files. Names, sorted.
 * @param {{ outputs: Record<string, { imports: { path: string, kind: string }[], entryPoint?: string }> }} meta
 */
export function filesForPart(meta, entryName, entryPoint) {
  const { outputs } = meta;
  const start = Object.keys(outputs).find((path) => outputs[path].entryPoint === entryPoint);
  if (start === undefined) return [];
  const first = Object.keys(outputs).find((path) => baseName(path) === entryName);
  if (first === undefined) throw new Error(`the build made no ${entryName}`);
  const already = staticImports(outputs, first);
  return [...staticImports(outputs, start)]
    .filter((path) => !already.has(path))
    .map(baseName)
    .sort();
}

/**
 * Puts the list of file names in the place of the placeholder in the text of the entry. A list
 * that cannot be placed is an error (somebody needs files that nobody asks for); an empty list
 * with no placeholder in the entry is fine: then no part of the page asks for them.
 */
export function fillPlaceholder(text, placeholder, names) {
  if (!text.includes(placeholder)) {
    if (names.length > 0) throw new Error("the entry lost its list of files, see build-lib.mjs");
    return text;
  }
  return text.split(placeholder).join(names.join(","));
}

/**
 * Problems of a folder that holds the build: the files on disk are exactly the files of the
 * list. Dot files such as .gitkeep are not the build's.
 * @param {string[]} onDisk names in the folder
 * @param {string[]} listed names from `shippedNames`
 */
export function folderProblems(onDisk, listed) {
  const problems = [];
  const disk = onDisk.filter((name) => !name.startsWith("."));
  for (const name of disk)
    if (!listed.includes(name)) problems.push(`${name} is in the folder but not in the build list`);
  for (const name of listed)
    if (!disk.includes(name)) problems.push(`${name} is in the build list but not in the folder`);
  return problems;
}

/**
 * Takes the indentation and the comments out of the styles (css`...`) of a source file. esbuild
 * minifies the code but leaves a template as it is. A line break stays a line break, so nothing
 * that was apart comes together. Only `css` templates: in `html` a space can be visible.
 * @param {string} source
 */
export function tightenStyles(source) {
  return source.replace(/\bcss`[^`]*`/g, (style) =>
    style.replace(/\/\*[^*]*\*+(?:[^/*][^*]*\*+)*\//g, "").replace(/\s*\n\s*/g, "\n"),
  );
}

/** `tightenStyles` for every file of our own, for both builds. */
export const tightStyles = {
  name: "tight-styles",
  setup(build) {
    build.onLoad({ filter: /[\\/]frontend[\\/](?:src|demo)[\\/].*\.ts$/ }, async ({ path }) => ({
      contents: tightenStyles(await readFile(path, "utf8")),
      loader: "ts",
    }));
  },
};

/**
 * The esbuild options of the panel, shared by the build and by the tests of the build.
 * Code that only a part of the page needs becomes a chunk next to the panel; the name of a chunk
 * has a hash of its content, so the same commit gives the same files.
 * @param {{ entry: string, outdir: string }} where
 */
export function panelOptions({ entry, outdir }, targets) {
  return {
    entryPoints: { "snugboard-panel": entry },
    entryNames: "[name]",
    chunkNames: "chunk-[hash]",
    outdir,
    bundle: true,
    splitting: true,
    format: "esm",
    platform: "browser",
    target: targets,
    minify: true,
    sourcemap: false,
    // Licence notices of bundled libraries go to separate files next to the file that holds them.
    legalComments: "external",
    metafile: true,
    // A word that the build replaces by the files that the rest of the page needs.
    define: { __SB_REST_FILES__: JSON.stringify(REST_PLACEHOLDER) },
    plugins: [tightStyles],
    logLevel: "info",
  };
}
