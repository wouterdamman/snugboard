import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildEntries,
  INFO_NAME,
  readZip,
  verifyPackage,
  writeZip,
} from "../../../scripts/package-lib.mjs";

type File = { path: string; data: Buffer };
const text = (s: string): Buffer => Buffer.from(s, "utf8");
const manifest = (version: string): File => ({
  path: "manifest.json",
  data: text(JSON.stringify({ domain: "snugboard", version })),
});

function goodFiles(version = "1.2.3"): File[] {
  return [
    { path: "LICENSE", data: text("licence text") },
    { path: "__init__.py", data: text("# init") },
    { path: "frontend/snugboard-panel.js", data: Buffer.alloc(2000, "x") },
    { path: "frontend/snugboard-start.js", data: text("// start") },
    manifest(version),
  ];
}

function zipOf(files: File[], version = "1.2.3"): Buffer {
  return writeZip(buildEntries(files, version).entries);
}

test("a good package has no problems, and the files are listed with their checksums", () => {
  const zip = zipOf(goodFiles());
  assert.deepEqual(verifyPackage(zip), []);
  const info = JSON.parse(
    readZip(zip)
      .find((f) => f.path === INFO_NAME)
      ?.data.toString("utf8") ?? "{}",
  );
  assert.equal(info.version, "1.2.3");
  assert.equal(info.files.length, 5);
  assert.match(info.files[0].sha256, /^[0-9a-f]{64}$/);
});

test("the same files give the same bytes, whatever their order", () => {
  const a = zipOf(goodFiles());
  const b = zipOf([...goodFiles()].reverse());
  assert.equal(a.equals(b), true);
});

test("the zip holds no time stamp from the machine", () => {
  const zip = zipOf(goodFiles());
  // DOS date 1980-01-01 (0x0021) at offset 12 of the first local header.
  assert.equal(zip.readUInt16LE(12), 0x0021);
});

test("a changed byte in a file is caught", () => {
  const zip = Buffer.from(zipOf(goodFiles()));
  const at = zip.indexOf("licence text");
  zip[at] = zip[at] === 0x6c ? 0x4c : 0x6c;
  assert.match(verifyPackage(zip).join("\n"), /bad CRC/);
});

test("a file that is not listed in the info file is caught", () => {
  const built = buildEntries(goodFiles(), "1.2.3");
  const extra = [...built.entries, { path: "extra.py", data: text("x") }];
  assert.match(
    verifyPackage(writeZip(extra)).join("\n"),
    /not listed in package-info.json: extra.py/,
  );
});

test("a listed checksum that does not match is caught", () => {
  const built = buildEntries(goodFiles(), "1.2.3");
  const entries = built.entries.map((e) =>
    e.path === "LICENSE" ? { path: e.path, data: text("another licence") } : e,
  );
  assert.match(
    verifyPackage(writeZip(entries)).join("\n"),
    /checksum or size differs: ?.*LICENSE|LICENSE/,
  );
});

test("a version that differs from the manifest is caught", () => {
  assert.match(verifyPackage(zipOf(goodFiles("1.2.3"), "9.9.9")).join("\n"), /version differs/);
});

test("a missing required file is caught", () => {
  const files = goodFiles().filter((f) => f.path !== "LICENSE");
  assert.match(verifyPackage(zipOf(files)).join("\n"), /missing: LICENSE/);
});

test("forbidden and unsafe files cannot be packaged", () => {
  for (const path of [
    "frontend/x.js.map",
    ".env",
    "__pycache__/a.pyc",
    "docs/private/n.md",
    "tests/a.py",
  ]) {
    assert.throws(
      () => buildEntries([...goodFiles(), { path, data: text("x") }], "1.2.3"),
      /forbidden file/,
      path,
    );
  }
  for (const path of ["../outside.py", "/abs.py", "a\\b.py", "a//b.py"]) {
    assert.throws(
      () => buildEntries([...goodFiles(), { path, data: text("x") }], "1.2.3"),
      /unsafe path/,
      path,
    );
  }
});

test("a zip with such a name inside is caught when verified", () => {
  const entries = [
    ...buildEntries(goodFiles(), "1.2.3").entries,
    { path: "../x.py", data: text("x") },
  ];
  assert.match(verifyPackage(writeZip(entries)).join("\n"), /unsafe path/);
});

test("a bundle that points at a source map is caught", () => {
  const files = goodFiles().map((f) =>
    f.path.endsWith(".js")
      ? { ...f, data: Buffer.from(`${"x".repeat(2000)}\n//# sourceMappingURL=a.js.map`) }
      : f,
  );
  assert.match(verifyPackage(zipOf(files)).join("\n"), /source map/);
});

test("garbage is not a package", () => {
  assert.match(
    verifyPackage(Buffer.from("not a zip at all, not a zip at all")).join("\n"),
    /not a zip/,
  );
});

// selectFiles: what may go into the package.
import { selectFiles } from "../../../scripts/package-lib.mjs";

const SELECT = {
  tracked: ["manifest.json", "__init__.py", "frontend/.gitkeep"],
  onDisk: [
    "manifest.json",
    "__init__.py",
    "frontend/.gitkeep",
    "frontend/snugboard-panel.js",
    "frontend/snugboard-panel.js.LEGAL.txt",
  ],
  build: ["frontend/snugboard-panel.js", "frontend/snugboard-panel.js.LEGAL.txt"],
  exclude: ["frontend/.gitkeep"],
  ignoredDirs: ["__pycache__"],
};

test("tracked files and the exact build output are selected", () => {
  const { include, problems } = selectFiles(SELECT);
  assert.deepEqual(problems, []);
  assert.deepEqual(include, [
    "__init__.py",
    "frontend/snugboard-panel.js",
    "frontend/snugboard-panel.js.LEGAL.txt",
    "manifest.json",
  ]);
});

test("an untracked file is refused by name, not skipped", () => {
  const { problems } = selectFiles({ ...SELECT, onDisk: [...SELECT.onDisk, "notes.txt"] });
  assert.deepEqual(problems, ["not tracked by git and not build output: notes.txt"]);
});

test("an extra file in frontend/ is refused by name", () => {
  const { problems } = selectFiles({
    ...SELECT,
    onDisk: [...SELECT.onDisk, "frontend/settings-copy.json"],
  });
  assert.deepEqual(problems, [
    "not tracked by git and not build output: frontend/settings-copy.json",
  ]);
});

test("a missing build output and a missing tracked file are reported", () => {
  const onDisk = SELECT.onDisk.filter(
    (p) => p !== "frontend/snugboard-panel.js" && p !== "__init__.py",
  );
  const text = selectFiles({ ...SELECT, onDisk }).problems.join("\n");
  assert.match(text, /build output missing, run the build: frontend\/snugboard-panel.js/);
  assert.match(text, /tracked but missing on disk: __init__.py/);
});

test("python cache folders are ignored, nothing else is", () => {
  const { problems } = selectFiles({
    ...SELECT,
    onDisk: [...SELECT.onDisk, "__pycache__/a.cpython-314.pyc"],
  });
  assert.deepEqual(problems, []);
});

test("verify with an exact list: an extra file in the zip and a missing file are reported", () => {
  const files = goodFiles();
  const expected = files.map((f) => f.path).filter((p) => p !== "LICENSE");
  assert.deepEqual(verifyPackage(zipOf(files), { expected }), []);
  const extra = [...files, { path: "extra.py", data: text("x") }];
  assert.match(
    verifyPackage(zipOf(extra), { expected }).join("\n"),
    /not expected in the package: extra.py/,
  );
  assert.match(
    verifyPackage(zipOf(files), { expected: [...expected, "store.py"] }).join("\n"),
    /expected but missing: store.py/,
  );
});

test("a local header name that differs from the central name is refused", () => {
  const zip = Buffer.from(zipOf(goodFiles()));
  const at = zip.indexOf("__init__.py"); // the first occurrence is the local header
  zip.write("__initx.py__".slice(0, "__init__.py".length), at, "utf8");
  assert.match(verifyPackage(zip).join("\n"), /local header/);
});

// Chunks (1.9): the package holds exactly the files of the build, as its metafile lists them.
const panelWith = (...chunks: string[]): File => ({
  path: "frontend/snugboard-panel.js",
  data: text(`${chunks.map((c) => `import("./${c}");`).join("")}${"x".repeat(2000)}`),
});
const chunkFile = (name: string): File => ({
  path: `frontend/${name}`,
  data: text(`export const part = "${name}";`),
});
const withoutPanel = () => goodFiles().filter((f) => f.path !== "frontend/snugboard-panel.js");
const CHUNKED = [panelWith("chunk-AAAAAAAA.js"), chunkFile("chunk-AAAAAAAA.js")];

test("a package with a chunk that the panel imports is good, with the exact list", () => {
  const files = [...withoutPanel(), ...CHUNKED];
  const expected = files.map((f) => f.path).filter((p) => p !== "LICENSE");
  assert.deepEqual(verifyPackage(zipOf(files), { expected }), []);
});

test("a chunk that the build list does not name is refused", () => {
  const files = [...withoutPanel(), ...CHUNKED, chunkFile("chunk-BBBBBBBB.js")];
  const expected = [...withoutPanel(), ...CHUNKED]
    .map((f) => f.path)
    .filter((p) => p !== "LICENSE");
  const text = verifyPackage(zipOf(files), { expected }).join("\n");
  assert.match(text, /not expected in the package: frontend\/chunk-BBBBBBBB\.js/);
});

test("a chunk that the build list names but the zip lacks is refused", () => {
  const files = [...withoutPanel(), panelWith("chunk-AAAAAAAA.js")];
  const expected = [...files.map((f) => f.path), "frontend/chunk-AAAAAAAA.js"].filter(
    (p) => p !== "LICENSE",
  );
  const text = verifyPackage(zipOf(files), { expected }).join("\n");
  assert.match(text, /expected but missing: frontend\/chunk-AAAAAAAA\.js/);
  assert.match(text, /imports chunk-AAAAAAAA\.js, which is not in the package/);
});

test("a chunk that no file imports is refused, even without a list", () => {
  const files = [...withoutPanel(), panelWith(), chunkFile("chunk-AAAAAAAA.js")];
  assert.match(verifyPackage(zipOf(files)).join("\n"), /no file imports it/);
});

test("a file in frontend/ that is not a file of the build is refused", () => {
  const files = [...goodFiles(), chunkFile("chunk-lower123.js")];
  assert.match(
    verifyPackage(zipOf(files)).join("\n"),
    /not a file of the build in frontend\/: frontend\/chunk-lower123\.js/,
  );
});

test("a chunk of an older build on disk is named as left over", () => {
  const { problems } = selectFiles({
    ...SELECT,
    build: [...SELECT.build, "frontend/chunk-AAAAAAAA.js"],
    onDisk: [...SELECT.onDisk, "frontend/chunk-AAAAAAAA.js", "frontend/chunk-OLDOLD01.js"],
  });
  assert.deepEqual(problems, [
    "left over from an older build, not in the list of this build: frontend/chunk-OLDOLD01.js",
  ]);
});

test("a chunk of the build that is missing on disk is reported", () => {
  const { problems } = selectFiles({
    ...SELECT,
    build: [...SELECT.build, "frontend/chunk-AAAAAAAA.js"],
  });
  assert.deepEqual(problems, ["build output missing, run the build: frontend/chunk-AAAAAAAA.js"]);
});

test("the bundle check runs on every file of the build, a chunk too", () => {
  const bad = { ...chunkFile("chunk-AAAAAAAA.js"), data: text('fetch("https://example.org/x")') };
  const files = [...withoutPanel(), panelWith("chunk-AAAAAAAA.js"), bad];
  assert.match(
    verifyPackage(zipOf(files)).join("\n"),
    /chunk-AAAAAAAA\.js: a URL that is not on the allow list/,
  );
});
