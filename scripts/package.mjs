// pnpm package: builds, then writes dist/snugboard-<version>.zip and its .sha256 file.
// node scripts/package.mjs --verify <zip>: checks an existing zip and exits 1 on any problem.
import { spawnSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { buildEntries, sha256, verifyPackage, writeZip } from "./package-lib.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const component = join(root, "custom_components/snugboard");

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    if (name.startsWith(".") || name === "__pycache__") continue; // .gitkeep and the like
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else if (!name.endsWith(".pyc")) out.push(full);
  }
  return out;
}

const args = process.argv.slice(2);
if (args[0] === "--verify") {
  const problems = verifyPackage(readFileSync(args[1] ?? ""));
  for (const p of problems) console.error(`package: ${p}`);
  if (problems.length > 0) process.exit(1);
  console.log(`package: ${args[1]} is good`);
} else {
  const built = spawnSync(process.execPath, [join(root, "scripts/build.mjs")], {
    stdio: "inherit",
  });
  if (built.status !== 0) process.exit(built.status ?? 1);
  const files = walk(component).map((full) => ({
    path: relative(component, full).split("\\").join("/"),
    data: readFileSync(full),
  }));
  files.push({ path: "LICENSE", data: readFileSync(join(root, "LICENSE")) });
  const manifest = JSON.parse(readFileSync(join(component, "manifest.json"), "utf8"));
  const { entries } = buildEntries(files, manifest.version);
  const zip = writeZip(entries);
  const problems = verifyPackage(zip);
  if (problems.length > 0) {
    for (const p of problems) console.error(`package: ${p}`);
    process.exit(1);
  }
  mkdirSync(join(root, "dist"), { recursive: true });
  const name = `snugboard-${manifest.version}.zip`;
  writeFileSync(join(root, "dist", name), zip);
  writeFileSync(join(root, "dist", `${name}.sha256`), `${sha256(zip)}  ${name}\n`);
  console.log(`package: dist/${name} (${entries.length} files, sha256 ${sha256(zip)})`);
}
