// The decisions of the build that tests can reach without running the whole build: which files the
// build makes, which of them a part of the page needs at once, and the checks that the shipped
// folder holds exactly those files. Used by build.mjs, package.mjs, check-bundle.mjs,
// check-licenses.mjs and serve.mjs, so every one of them reads the same list.
//
// The list comes from the esbuild metafile of the panel build (dist/panel-meta.json, never inside
// the component folder), not from a pattern over the folder.

import { readFile } from "node:fs/promises";

export const PANEL_FILE = "snugboard-panel.js";
/** The first file for an old browser (frontend/src/start.ts). */
export const START_FILE = "snugboard-start.js";
/** Where the build writes the metafile of the panel. Relative to the root of the repository. */
export const PANEL_META = "dist/panel-meta.json";
/** The folder that the panel is built into, relative to the root of the repository. */
export const PANEL_DIR = "custom_components/snugboard/frontend";
/** The code that every page but the home needs besides the first load (contract 1.9, section 1). */
export const REST_ENTRY = "frontend/src/app/rest.ts";
/** The edit mode (contract 2.3a). Only who changes the dashboard downloads it. */
export const EDIT_ENTRY = "frontend/src/app/edit.ts";
/** Screens of the edit mode that are rarely opened: a file each, with words of its own. */
export const EDIT_PAGES = {
  /** Its words are the ones of the edit mode. */
  gear: { entry: "frontend/src/edit/look.ts", words: [] },
  safety: {
    entry: "frontend/src/edit/safety-page.ts",
    words: ["frontend/src/i18n/en-safety.ts", "frontend/src/i18n/nl-safety.ts"],
  },
  setup: {
    entry: "frontend/src/edit/setup-page.ts",
    words: ["frontend/src/i18n/en-setup.ts", "frontend/src/i18n/nl-setup.ts"],
  },
  file: {
    entry: "frontend/src/edit/file-page.ts",
    words: ["frontend/src/i18n/en-file.ts", "frontend/src/i18n/nl-file.ts"],
  },
  modules: {
    entry: "frontend/src/edit/modules-page.ts",
    words: ["frontend/src/i18n/en-modules.ts", "frontend/src/i18n/nl-modules.ts"],
  },
  /** The part Energy of Extras (contract 3.3d), with its words in both languages. */
  energy: { entry: "frontend/src/edit/energy-part.ts", words: [] },
  room: {
    entry: "frontend/src/edit/room-page.ts",
    words: ["frontend/src/i18n/en-room.ts", "frontend/src/i18n/nl-room.ts"],
  },
};
/** The words that come with the rest of the pages, and with the edit mode: a file per language. */
export const WORD_ENTRIES = {
  rest: ["frontend/src/app/words-en.ts", "frontend/src/app/words-nl.ts"],
  edit: ["frontend/src/i18n/en-edit.ts", "frontend/src/i18n/nl-edit.ts"],
};
/** The parts that a page asks for by name (`preloadFiles` in frontend/src/app/preload.ts). */
export const PART_ENTRIES = {
  rest: REST_ENTRY,
  lamps: "frontend/src/cards/parts/lamps.ts",
  // The Energy page (contract 3.3d). Not a card.
  energy: "frontend/src/cards/parts/energy.ts",
  entries: "frontend/src/cards/parts/entries.ts",
  climate: "frontend/src/cards/parts/climate.ts",
  controls: "frontend/src/cards/parts/controls.ts",
  covers: "frontend/src/cards/parts/covers.ts",
  media: "frontend/src/cards/parts/media.ts",
  camera: "frontend/src/cards/parts/camera.ts",
  // Home with modules (contract 3.2). Not a card.
  extras: "frontend/src/modules/arrange.ts",
  other: "frontend/src/cards/parts/other.ts",
  remote: "frontend/src/cards/parts/remote.ts",
  security: "frontend/src/cards/parts/security.ts",
  group: "frontend/src/cards/parts/group.ts",
  speakers: "frontend/src/cards/parts/speakers.ts",
};
/** Replaced after the build by the files of the parts. See `partFiles` and `fillPlaceholder`. */
export const PARTS_PLACEHOLDER = "@@part-files@@";

/** A file made by the build, by its name: the panel, a chunk (eight capitals or digits), a font, or a licence file of one. */
export const SHIPPED_NAME =
  /^(?:(?:snugboard-panel|snugboard-start|chunk-[A-Z0-9]{8})\.js(?:\.LEGAL\.txt)?|font-[A-Z0-9]{8}\.woff2|font-(?:legible|round)-OFL\.txt)$/;
export const CHUNK_NAME = /^chunk-[A-Z0-9]{8}\.js$/;
/** A font, by the hash of what is in it (frontend/src/design/fonts.ts). */
export const FONT_NAME = /^font-[A-Z0-9]{8}\.woff2$/;
/** The licences of the fonts, from frontend/fonts/. They ship next to them. */
export const FONT_LICENCES = ["legible-OFL.txt", "round-OFL.txt"];
/** How esbuild treats a font, in both builds: a file next to the others, and its address in the code. */
export const FONT_OPTIONS = { loader: { ".woff2": "file" }, assetNames: "font-[hash]" };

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

/** Every file that is not the entry is named so (`chunkNames`). */
const CHUNK = /^chunk-([A-Z0-9]{8})\.js$/;

/**
 * The files of every part, as "rest:A,B;lamps:C" for chunk-A.js and so on: a name without what every name
 * has, because this list is in the first load. What the rest already asks for is left
 * out of the other parts, because no part is used without the rest.
 */
export function partFiles(meta, entryName, entries = PART_ENTRIES) {
  const rest = filesForPart(meta, entryName, entries.rest);
  return Object.entries(entries)
    .map(([name, entry]) => {
      const files = filesForPart(meta, entryName, entry);
      return [name, name === "rest" ? files : files.filter((file) => !rest.includes(file))];
    })
    .filter(([, files]) => files.length > 0)
    .map(([name, files]) => {
      const odd = files.find((file) => !CHUNK.test(file));
      if (odd !== undefined) throw new Error(`the file ${odd} of a part has another form of name`);
      return `${name}:${files.map((file) => file.replace(CHUNK, "$1")).join(",")}`;
    })
    .join(";");
}

/**
 * Puts the list of file names in the place of the placeholder in the text of the entry. A list
 * that cannot be placed is an error (somebody needs files that nobody asks for); an empty list
 * with no placeholder in the entry is fine: then no part of the page asks for them.
 */
export function fillPlaceholder(text, placeholder, list) {
  if (!text.includes(placeholder)) {
    if (list !== "") throw new Error("the entry lost its list of files, see build-lib.mjs");
    return text;
  }
  return text.split(placeholder).join(list);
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
 * minifies the code but leaves a template as it is. A line break goes only
 * next to a sign that separates by itself (`;`, `{`, `,` and before `}`), so nothing that was apart comes
 * together. Only `css` templates: in `html` a space can be visible.
 * @param {string} source
 */
export function tightenStyles(source) {
  return source.replace(/\bcss`[^`]*`/g, (style) =>
    style
      .replace(/\/\*[^*]*\*+(?:[^/*][^*]*\*+)*\//g, "")
      .replace(/\s*\n\s*/g, "\n")
      // After what is filled in, the break stays: nobody knows how that ends.
      .replace(/(?<!\$\{[^{}\n]*)\}\n/g, "}")
      .replace(/([;{,])\n/g, "$1")
      .replace(/, /g, ",")
      .replace(/([ (,])0\.(?=\d)/g, "$1.")
      .replace(/#([\da-f])\1([\da-f])\2([\da-f])\3(?![\da-f])/g, "#$1$2$3")
      .replace(/;?\n?\}(?=\n|\}|`|[^`\n]*\{)/g, "}")
      .replace(/ \{/g, "{")
      .replace(/(^|[;{}\n])([-\w]+): /g, "$1$2:"),
  );
}

/** Where a part of the source ends that says nothing about templates: a text, a comment or a pattern. */
const SKIP = [
  /\/\/[^\n]*/y,
  /\/\*[\s\S]*?\*\//y,
  /"(?:[^"\\\n]|\\.)*"/y,
  /'(?:[^'\\\n]|\\.)*'/y,
  // A `/` is a pattern only after a sign that cannot end a value.
  /(?<=[(,=:[!&|?{};]\s*)\/(?:[^/\\[\n]|\\.|\[(?:[^\]\\\n]|\\.)*\])+\//y,
];

/**
 * Takes the indentation out of the pages (html`...` and svg`...`): esbuild leaves a template as it is. The line
 * break stays, and a browser shows a line break with or without spaces as the same one space. Nothing
 * of ours keeps white space (`white-space: pre`); a test looks for that.
 * @param {string} source
 */
export function tightenPages(source) {
  let out = "";
  let at = 0;
  // What we are in: a template (is it a page?), or code with the braces that are open in it.
  const inside = [{ braces: 0 }];
  while (at < source.length) {
    const here = inside[inside.length - 1];
    const sign = source[at];
    let step = 1;
    if ("page" in here) {
      if (sign === "\\") step = 2;
      else if (sign === "`") inside.pop();
      else if (source.startsWith("${", at)) {
        inside.push({ braces: 0 });
        step = 2;
      } else if (here.page && sign === "\n") {
        out += sign;
        at += /^\n[ \t]*/.exec(source.slice(at, at + 200))[0].length;
        continue;
      }
    } else {
      for (const pattern of SKIP) {
        pattern.lastIndex = at;
        const found = pattern.exec(source);
        if (found !== null) step = Math.max(step, found[0].length);
      }
      if (step === 1) {
        if (sign === "`") inside.push({ page: /\b(?:html|svg)$/.test(source.slice(0, at)) });
        else if (sign === "{") here.braces += 1;
        else if (sign === "}" && here.braces > 0) here.braces -= 1;
        else if (sign === "}") inside.pop();
      }
    }
    out += source.slice(at, at + step);
    at += step;
  }
  if (inside.length !== 1) throw new Error("the templates of a file could not be read");
  return out;
}

/** `tightenStyles` and `tightenPages` for every file of our own, for both builds. */
export const tightStyles = {
  name: "tight-styles",
  setup(build) {
    build.onLoad({ filter: /[\\/]frontend[\\/](?:src|demo)[\\/].*\.ts$/ }, async ({ path }) => ({
      contents: tightenPages(tightenStyles(await readFile(path, "utf8"))),
      loader: "ts",
    }));
  },
};

/**
 * The esbuild options of the first file for an old browser: one classic script, for browsers of
 * 2016 and later, so that even a browser that is far too old can read it and say so.
 */
export function startOptions({ entry, outdir }) {
  return {
    entryPoints: { "snugboard-start": entry },
    outdir,
    bundle: true,
    format: "iife",
    platform: "browser",
    target: "es2015",
    minify: true,
    sourcemap: false,
    legalComments: "none",
    metafile: true,
    logLevel: "info",
  };
}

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
    ...FONT_OPTIONS,
    // Licence notices of bundled libraries go to separate files next to the file that holds them.
    legalComments: "external",
    metafile: true,
    // A word that the build replaces by the files of the parts of the page.
    define: { __SB_PART_FILES__: JSON.stringify(PARTS_PLACEHOLDER) },
    plugins: [tightStyles],
    logLevel: "info",
  };
}
