#!/usr/bin/env node
// Licence scan of every installed dependency, offline: JavaScript from node_modules/.pnpm (dev
// dependencies included) and Python from .venv. The decisions are in check-licenses-lib.mjs and the
// allowlist and exceptions in scripts/licenses.json.
// Usage: node scripts/check-licenses.mjs [--root <dir>]
// Exit 0: every licence passes. Exit 1: a licence fails or the config has a problem.
// Exit 2: the installed packages cannot be read (run pnpm install and uv sync --frozen first).
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
import { FONT_OPTIONS, PANEL_META, shippedNames } from "./build-lib.mjs";
import {
  checkPackages,
  jsPackageInfo,
  pyPackageInfo,
  shippedProblems,
  summariseCounts,
} from "./check-licenses-lib.mjs";

const defaultRoot = fileURLToPath(new URL("..", import.meta.url));

function isDir(path) {
  return existsSync(path) && statSync(path).isDirectory();
}

/** Every package.json under node_modules/.pnpm/*\/node_modules/ (scoped names included). */
export function readJsPackages(root) {
  const store = join(root, "node_modules", ".pnpm");
  if (!isDir(store))
    throw new Error(`no pnpm store at ${store}: run pnpm install --frozen-lockfile`);
  const infos = [];
  const addPackage = (dir) => {
    const file = join(dir, "package.json");
    if (!existsSync(file)) return;
    try {
      infos.push({ ...jsPackageInfo(JSON.parse(readFileSync(file, "utf8"))), kind: "js" });
    } catch (error) {
      infos.push({
        name: dir,
        version: "?",
        expression: null,
        note: `package.json cannot be read: ${error.message}`,
        kind: "js",
      });
    }
  };
  for (const entry of readdirSync(store)) {
    const modules = join(store, entry, "node_modules");
    if (!isDir(modules)) continue;
    for (const name of readdirSync(modules)) {
      if (name.startsWith(".")) continue;
      const dir = join(modules, name);
      if (name.startsWith("@")) {
        for (const sub of readdirSync(dir)) addPackage(join(dir, sub));
      } else {
        addPackage(dir);
      }
    }
  }
  return infos;
}

/** Every dist-info METADATA file in the project virtual environment. */
export function readPyPackages(root) {
  const site = join(root, ".venv", "lib", "python3.14", "site-packages");
  if (!isDir(site)) throw new Error(`no Python environment at ${site}: run uv sync --frozen`);
  const infos = [];
  for (const entry of readdirSync(site)) {
    if (!entry.endsWith(".dist-info")) continue;
    const file = join(site, entry, "METADATA");
    if (!existsSync(file)) {
      infos.push({
        name: entry,
        version: "?",
        expression: null,
        note: "no METADATA file",
        kind: "py",
      });
      continue;
    }
    infos.push({ ...pyPackageInfo(readFileSync(file, "utf8")), kind: "py" });
  }
  return infos;
}

const PLAYWRIGHT_RE = /^(?:@playwright\/|playwright(?:-|$))/;

/** Reads the repository and decides every package. Returns the counts and the report. */
export function scanRepo(root) {
  const config = JSON.parse(readFileSync(join(root, "scripts", "licenses.json"), "utf8"));
  const infos = [...readJsPackages(root), ...readPyPackages(root)];
  const { results, problems } = checkPackages(infos, config);
  const byName = (a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version);
  const js = results.filter((r) => r.kind === "js").sort(byName);
  const py = results.filter((r) => r.kind === "py").sort(byName);
  const playwright = js.filter((r) => PLAYWRIGHT_RE.test(r.name));
  return { js, py, playwright, problems, results };
}

function printSummary(scan) {
  console.log(
    `check-licenses: JavaScript packages scanned: ${scan.js.length} ` +
      `(@playwright/test related: ${scan.playwright.length}: ${scan.playwright.map((r) => r.key).join(", ")})`,
  );
  console.log(`check-licenses: Python packages scanned: ${scan.py.length}`);
  console.log("");
  console.log("licence counts (JavaScript and Python together):");
  for (const [expression, count] of summariseCounts(scan.results)) {
    console.log(`  ${String(count).padStart(4)}  ${expression}`);
  }
  console.log("");
  for (const result of scan.results.filter((r) => r.excepted !== null)) {
    console.log(`excepted: ${result.key} (${result.expression}): ${result.excepted}`);
  }
  const failures = scan.results.filter((r) => !r.ok);
  for (const result of failures) {
    console.log(`FAIL ${result.key} (${result.expression ?? "no licence"}): ${result.why}`);
  }
  for (const problem of scan.problems) console.log(`FAIL config: ${problem}`);
  const total = failures.length + scan.problems.length;
  if (total === 0) {
    console.log("check-licenses: ok (every licence is on the allowlist or excepted)");
  } else {
    console.log(`check-licenses: ${total} failure(s)`);
  }
  return total;
}

async function main(argv) {
  const flag = argv.indexOf("--root");
  const root = flag === -1 ? defaultRoot : resolve(argv[flag + 1] ?? "");
  let scan;
  try {
    scan = scanRepo(root);
  } catch (error) {
    console.error(`check-licenses: ${error.message}`);
    process.exitCode = 2;
    return;
  }
  // The exceptions say "not shipped": bundle the panel (nothing is written) and prove it.
  const config = JSON.parse(readFileSync(join(root, "scripts", "licenses.json"), "utf8"));
  const bundle = await build({
    entryPoints: [join(root, "frontend/src/index.ts")],
    bundle: true,
    write: false,
    metafile: true,
    format: "esm",
    platform: "browser",
    outdir: join(root, "dist/unused"),
    ...FONT_OPTIONS,
    logLevel: "silent",
  });
  // Every licence file of the build (the panel and its chunks), as the metafile of the build lists them.
  const legalDir = join(root, "custom_components/snugboard/frontend");
  const metaFile = join(root, PANEL_META);
  const legalNames = existsSync(metaFile)
    ? shippedNames(JSON.parse(readFileSync(metaFile, "utf8"))).filter((n) =>
        n.endsWith(".LEGAL.txt"),
      )
    : [];
  const shipped = shippedProblems(
    Object.keys(bundle.metafile.inputs).map((path) => `/${path}`),
    legalNames.map((n) => readFileSync(join(legalDir, n), "utf8")).join("\n"),
    config.exceptions,
  );
  for (const problem of shipped) {
    console.log(`FAIL shipped: ${problem}`);
  }
  if (shipped.length > 0) {
    process.exitCode = 1;
    return;
  }
  console.log(
    `check-licenses: no excepted package is in the bundle (${Object.keys(bundle.metafile.inputs).length} bundle inputs checked)`,
  );
  // exitCode, not process.exit: a piped stdout is not flushed by process.exit.
  process.exitCode = printSummary(scan) === 0 ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await main(process.argv);
}
