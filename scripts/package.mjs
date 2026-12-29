// pnpm package: builds, then writes dist/snugboard-<version>.zip and its .sha256 file.
// node scripts/package.mjs --verify <zip>: checks an existing zip, including the exact file
// list, and exits 1 on any problem.
//
// What goes in: the files git tracks in custom_components/snugboard/ and the exact build output
// (the panel, its chunks and their licence files), as the metafile of the build lists them
// (dist/panel-meta.json). Anything else on disk in that folder makes the
// command stop and name the file: an untracked note or a copy of a settings file must never
// ship by accident.
import { spawnSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { PANEL_META, shippedNames } from "./build-lib.mjs";
import { buildEntries, selectFiles, sha256, verifyPackage, writeZip } from "./package-lib.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const COMPONENT = "custom_components/snugboard";
const component = join(root, COMPONENT);
// The build output, exactly, from the metafile that scripts/build.mjs writes. Never tracked. No
// metafile means no build: that is an error, not an empty list.
function buildFiles() {
  try {
    const meta = JSON.parse(readFileSync(join(root, PANEL_META), "utf8"));
    return shippedNames(meta).map((name) => `frontend/${name}`);
  } catch (error) {
    console.error(
      `package: no usable list of the build in ${PANEL_META} (${error instanceof Error ? error.message : error}), run pnpm build first`,
    );
    process.exit(2);
  }
}
// Tracked, but not part of the package.
const EXCLUDE = ["frontend/.gitkeep"];
// Directories that Python makes and git ignores; their content is never packaged.
const IGNORED_DIRS = ["__pycache__"];

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

function trackedFiles() {
  const result = spawnSync("git", ["ls-files", "-z", "--", COMPONENT], {
    cwd: root,
    encoding: "utf8",
  });
  if (result.status !== 0)
    throw new Error("git ls-files failed, the package is built from a git checkout");
  return result.stdout
    .split("\0")
    .filter(Boolean)
    .map((p) => p.slice(COMPONENT.length + 1));
}

function selection() {
  const onDisk = walk(component).map((full) => relative(component, full).split("\\").join("/"));
  return selectFiles({
    tracked: trackedFiles(),
    onDisk,
    build: buildFiles(),
    exclude: EXCLUDE,
    ignoredDirs: IGNORED_DIRS,
  });
}

const args = process.argv.slice(2);
if (args[0] === "--verify") {
  const { include, problems: selectProblems } = selection();
  const problems = [
    ...selectProblems,
    ...verifyPackage(readFileSync(args[1] ?? ""), { expected: include }),
  ];
  for (const p of problems) console.error(`package: ${p}`);
  if (problems.length > 0) process.exit(1);
  console.log(`package: ${args[1]} is good`);
} else {
  const built = spawnSync(process.execPath, [join(root, "scripts/build.mjs")], {
    stdio: "inherit",
  });
  if (built.status !== 0) process.exit(built.status ?? 1);
  const { include, problems: selectProblems } = selection();
  if (selectProblems.length > 0) {
    for (const p of selectProblems) console.error(`package: ${p}`);
    process.exit(1);
  }
  const files = include.map((path) => ({ path, data: readFileSync(join(component, path)) }));
  files.push({ path: "LICENSE", data: readFileSync(join(root, "LICENSE")) });
  const manifest = JSON.parse(readFileSync(join(component, "manifest.json"), "utf8"));
  const { entries } = buildEntries(files, manifest.version);
  const zip = writeZip(entries);
  const problems = verifyPackage(zip, { expected: include });
  if (problems.length > 0) {
    for (const p of problems) console.error(`package: ${p}`);
    process.exit(1);
  }
  mkdirSync(join(root, "dist"), { recursive: true });
  const name = `snugboard-${manifest.version}.zip`;
  writeFileSync(join(root, "dist", name), zip);
  writeFileSync(join(root, "dist", `${name}.sha256`), `${sha256(zip)}  ${name}\n`);
  console.log(`package: dist/${name} (${entries.length} files)`);
  console.log(`package: sha256 ${sha256(zip)}`);
}
