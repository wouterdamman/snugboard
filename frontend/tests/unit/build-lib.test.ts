import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { build } from "esbuild";
import {
  CHUNK_NAME,
  filesForPart,
  fillPlaceholder,
  folderProblems,
  PARTS_PLACEHOLDER,
  panelOptions,
  partFiles,
  shippedNames,
  tightenPages,
  tightenStyles,
} from "../../../scripts/build-lib.mjs";
import { repoFiles } from "../../../scripts/test-layout.mjs";

const root = join(import.meta.dirname, "../../..");

// A tiny panel with one part on demand, built with the options of the real panel.
const SOURCES: Record<string, string> = {
  "entry.ts":
    'import { shared } from "./shared.ts";\n' +
    "declare const __SB_PART_FILES__: string;\n" +
    "export const list = __SB_PART_FILES__;\n" +
    "export const first = shared('first');\n" +
    'export const load = () => import("./rest.ts");\n',
  "shared.ts": "export const shared = (s: string) => s.repeat(3) + Math.random;\n",
  "rest.ts":
    'import { shared } from "./shared.ts";\nimport { deep } from "./deep.ts";\n' +
    "export const part = shared('rest') + deep;\n",
  "deep.ts": "export const deep = 'deep'.padEnd(40, 'x');\n",
};

async function buildFixture(sources = SOURCES) {
  const dir = mkdtempSync(join(tmpdir(), "sb-build-"));
  mkdirSync(join(dir, "in"));
  for (const [name, text] of Object.entries(sources)) writeFileSync(join(dir, "in", name), text);
  const outdir = join(dir, "out");
  const result = await build({
    ...panelOptions({ entry: join(dir, "in/entry.ts"), outdir }, ["chrome67"]),
    absWorkingDir: dir,
    logLevel: "silent",
  });
  return { dir, outdir, meta: result.metafile };
}

const hashOf = (dir: string) =>
  Object.fromEntries(
    readdirSync(dir).map((name) => [
      name,
      createHash("sha256")
        .update(readFileSync(join(dir, name)))
        .digest("hex"),
    ]),
  );

test("code that a part needs becomes chunk-<hash>.js next to the panel, and the build says which files it made", async () => {
  const one = await buildFixture();
  try {
    const names = readdirSync(one.outdir).sort();
    assert.ok(names.includes("snugboard-panel.js"));
    const chunks = names.filter((n) => CHUNK_NAME.test(n));
    assert.ok(chunks.length >= 1, `chunks: ${names.join(", ")}`);
    assert.deepEqual(shippedNames(one.meta), names);
    assert.deepEqual(folderProblems(names, shippedNames(one.meta)), []);
  } finally {
    rmSync(one.dir, { recursive: true, force: true });
  }
});

test("the same sources give the same files and the same bytes", async () => {
  const a = await buildFixture();
  const b = await buildFixture();
  try {
    assert.deepEqual(hashOf(a.outdir), hashOf(b.outdir));
  } finally {
    rmSync(a.dir, { recursive: true, force: true });
    rmSync(b.dir, { recursive: true, force: true });
  }
});

test("the panel imports a chunk by an address relative to itself", async () => {
  const one = await buildFixture();
  try {
    const text = readFileSync(join(one.outdir, "snugboard-panel.js"), "utf8");
    assert.match(text, /import\("\.\/chunk-[A-Z0-9]{8}\.js"\)/);
    assert.doesNotMatch(text, /import\("\//);
  } finally {
    rmSync(one.dir, { recursive: true, force: true });
  }
});

test("the files that a part needs are those it imports, minus what the first load imports", async () => {
  const one = await buildFixture();
  try {
    const needed = filesForPart(one.meta, "snugboard-panel.js", "in/rest.ts");
    assert.ok(needed.length >= 1);
    for (const name of needed) assert.match(name, CHUNK_NAME);
    const entryKey = Object.keys(one.meta.outputs).find((k) => k.endsWith("/snugboard-panel.js"));
    const entryImports = (one.meta.outputs[entryKey as string]?.imports ?? [])
      .filter((i) => i.kind === "import-statement")
      .map((i) => i.path.split("/").pop());
    for (const name of entryImports) assert.ok(!needed.includes(name as string));
    // A build without that part has no files for it.
    assert.deepEqual(filesForPart(one.meta, "snugboard-panel.js", "in/none.ts"), []);
  } finally {
    rmSync(one.dir, { recursive: true, force: true });
  }
});

test("the files of the parts: what the rest asks for is not in another part, and no part is empty", () => {
  const file = (entryPoint: string | undefined, ...imports: string[]) => ({
    ...(entryPoint === undefined ? {} : { entryPoint }),
    imports: imports.map((path) => ({ path, kind: "import-statement" })),
  });
  const meta = {
    outputs: {
      "o/snugboard-panel.js": file(undefined, "o/first.js"),
      "o/first.js": file(undefined),
      "o/chunk-RRRRRRRR.js": file("rest.ts", "o/first.js", "o/chunk-SSSSSSSS.js"),
      "o/chunk-SSSSSSSS.js": file(undefined),
      "o/chunk-LLLLLLLL.js": file(
        "lamps.ts",
        "o/chunk-SSSSSSSS.js",
        "o/chunk-DDDDDDDD.js",
        "o/first.js",
      ),
      "o/chunk-DDDDDDDD.js": file(undefined),
    },
  };
  const entries = { rest: "rest.ts", lamps: "lamps.ts", none: "none.ts" };
  assert.equal(
    partFiles(meta, "snugboard-panel.js", entries),
    "rest:RRRRRRRR,SSSSSSSS;lamps:DDDDDDDD,LLLLLLLL",
  );
});

test("the list goes into the entry in the place of the word, and nowhere else", async () => {
  const one = await buildFixture();
  try {
    const text = readFileSync(join(one.outdir, "snugboard-panel.js"), "utf8");
    assert.ok(text.includes(PARTS_PLACEHOLDER));
    const filled = fillPlaceholder(text, PARTS_PLACEHOLDER, "rest:AAAAAAAA,BBBBBBBB");
    assert.ok(filled.includes("AAAAAAAA,BBBBBBBB"));
    assert.ok(!filled.includes(PARTS_PLACEHOLDER));
  } finally {
    rmSync(one.dir, { recursive: true, force: true });
  }
});

test("without a part on demand the panel is one file and nothing is lost", async () => {
  const one = await buildFixture({
    "entry.ts": "declare const __SB_PART_FILES__: string;\nexport const a = 1;\n",
  });
  try {
    assert.deepEqual(readdirSync(one.outdir).sort(), ["snugboard-panel.js"]);
    assert.deepEqual(shippedNames(one.meta), ["snugboard-panel.js"]);
    // No word in the entry and no files for it: fine.
    assert.equal(fillPlaceholder("export{}", PARTS_PLACEHOLDER, ""), "export{}");
  } finally {
    rmSync(one.dir, { recursive: true, force: true });
  }
});

test("a list that nobody asks for is a broken build", () => {
  assert.throws(
    () => fillPlaceholder("export{}", PARTS_PLACEHOLDER, "rest:AAAAAAAA"),
    /lost its list/,
  );
});

test("a build that makes a file of another shape, or no panel, is refused", () => {
  const meta = (...names: string[]) => ({
    outputs: Object.fromEntries(names.map((n) => [`x/${n}`, {}])),
  });
  assert.throws(() => shippedNames(meta("snugboard-panel.js", "other.js")), /unknown shape/);
  assert.throws(() => shippedNames(meta("snugboard-panel.js", "chunk-abc.js")), /unknown shape/);
  assert.throws(() => shippedNames(meta("chunk-AAAAAAAA.js")), /no snugboard-panel.js/);
  assert.throws(
    () => shippedNames(meta("snugboard-panel.js.map", "snugboard-panel.js")),
    /unknown shape/,
  );
  for (const font of [
    "font-AAAAAAAA.woff",
    "font-aaaaaaaa.woff2",
    "legible.woff2",
    "font-x-OFL.txt",
  ])
    assert.throws(() => shippedNames(meta("snugboard-panel.js", font)), /unknown shape/, font);
  assert.deepEqual(
    shippedNames(meta("snugboard-panel.js.LEGAL.txt", "snugboard-panel.js", "chunk-AAAAAAAA.js")),
    ["chunk-AAAAAAAA.js", "snugboard-panel.js", "snugboard-panel.js.LEGAL.txt"],
  );
});

test("a missing chunk and an extra file in the folder are named", () => {
  const listed = ["snugboard-panel.js", "chunk-AAAAAAAA.js"];
  assert.deepEqual(folderProblems(["snugboard-panel.js", ".gitkeep"], listed), [
    "chunk-AAAAAAAA.js is in the build list but not in the folder",
  ]);
  assert.deepEqual(
    folderProblems(["snugboard-panel.js", "chunk-AAAAAAAA.js", "chunk-BBBBBBBB.js"], listed),
    ["chunk-BBBBBBBB.js is in the folder but not in the build list"],
  );
});

test("styles lose their indentation and comments, and nothing that was apart comes together", () => {
  const source = [
    "const a = css`",
    "  .a .b {",
    "    /* why */",
    "    margin: 0",
    "      1px;",
    "  }`;",
    "const b = html`<p>",
    "  x</p>`;",
  ].join("\n");
  assert.equal(
    tightenStyles(source),
    "const a = css`\n.a .b{margin:0\n1px}`;\nconst b = html`<p>\n  x</p>`;",
  );
});

test("tight styles keep what separates: descendants, values and what is filled in", () => {
  const source = [
    "css`",
    "  @media (min-width: 2px) {",
    "    .a:not(.b) .c,",
    "    .a > .d {",
    "      margin: 0 auto;",
    "      --x: 1px;",
    "    }",
    "  }",
    "  ${more}",
    "  .e {",
    "    ${rules}",
    "  }",
    "`",
  ].join("\n");
  assert.equal(
    tightenStyles(source),
    "css`\n@media (min-width: 2px){.a:not(.b) .c,.a > .d{margin:0 auto;--x:1px}}${more}\n.e{${rules}}`",
  );
});

test("tight pages lose the indentation of a page, also inside a page, and nothing else", () => {
  const source = [
    "// don't stop at ` or {",
    "const pattern = /[`'\"/]{2}/;",
    "const text = `keep",
    "    this ${a ? `and",
    '    this` : "}"}`;',
    "const page = html`<p",
    '    class="a"',
    "  >${rows.map((row) => {",
    "      return html`<b>",
    "        ${row}",
    "      </b>`;",
    "    })}",
    "  </p>`;",
  ].join("\n");
  const wanted = source
    .replace('\n    class="a"\n  >', '\nclass="a"\n>')
    .replace("<b>\n        ${row}\n      </b>", "<b>\n${row}\n</b>")
    .replace("})}\n  </p>", "})}\n</p>");
  assert.equal(tightenPages(source), wanted);
  assert.throws(() => tightenPages("const a = html`<p>"), /could not be read/);
});

test("nothing of ours in a page keeps white space, or the shorter pages would look different", () => {
  const files = repoFiles(root).filter(
    (path) =>
      /^frontend\/(?:src|demo)\/.*\.ts$/.test(path) &&
      /from "lit"/.test(readFileSync(join(root, path), "utf8")),
  );
  assert.ok(files.length > 30);
  for (const path of files) {
    const text = readFileSync(join(root, path), "utf8");
    assert.doesNotMatch(text, /white-space:\s*(?:pre|break)|<pre/, path);
    // A text area keeps what stands in the page between its tags: that must be nothing. Its text comes
    // through a property.
    const empty = text.split("></textarea>").length;
    assert.equal(text.split("<textarea").length, empty, path);
  }
});
