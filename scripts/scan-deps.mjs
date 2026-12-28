#!/usr/bin/env node
// Dependency scan with osv-scanner (pinned, see scripts/tools.json) over the repository's lock files.
// Usage: node scripts/scan-deps.mjs [--root <dir>]
// Exit 0: no known vulnerability. Exit 1: at least one. Exit 2: the scanner or the setup failed.
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { toolPath } from "./tool-path.mjs";

const defaultRoot = fileURLToPath(new URL("..", import.meta.url));
export const LOCKFILES = ["pnpm-lock.yaml", "uv.lock"];

/**
 * Scans the lock files that exist in `root`. Returns { scanned, skipped, findings }, where each
 * finding is { id, package, version, lockfile }. Throws when the scanner fails for another reason.
 */
export async function scanDeps(root) {
  const present = LOCKFILES.filter((name) => existsSync(join(root, name)));
  const skipped = LOCKFILES.filter((name) => !present.includes(name));
  if (present.length === 0) throw new Error(`no lock file found in ${root}`);
  const osv = await toolPath("osv-scanner");
  const work = mkdtempSync(join(tmpdir(), "snugboard-deps-"));
  try {
    const report = join(work, "osv.json");
    // Argument array, no shell. The 2.x CLI takes one --lockfile flag per file.
    const args = [
      "scan",
      "source",
      ...present.map((name) => `--lockfile=${join(root, name)}`),
      "--format",
      "json",
      "--output-file",
      report,
      "--verbosity",
      "warn",
    ];
    const result = spawnSync(osv, args, {
      cwd: root,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    });
    // osv-scanner: 0 no vulnerability, 1 vulnerabilities found. Anything else is a failure.
    if (result.error || (result.status !== 0 && result.status !== 1)) {
      throw new Error(
        `osv-scanner failed (exit ${result.status ?? "none"}): ${(result.stderr || "").trim().slice(0, 500)}`,
      );
    }
    const json = JSON.parse(readFileSync(report, "utf8"));
    const findings = [];
    for (const item of json.results ?? []) {
      const lockfile = basename(item.source?.path ?? "");
      for (const pkg of item.packages ?? []) {
        for (const vuln of pkg.vulnerabilities ?? []) {
          findings.push({
            id: vuln.id,
            package: pkg.package.name,
            version: pkg.package.version,
            lockfile,
          });
        }
      }
    }
    if (result.status === 1 && findings.length === 0) {
      throw new Error("osv-scanner exited 1 but its report lists no vulnerability");
    }
    return { scanned: present, skipped, findings };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

async function main(argv) {
  const flag = argv.indexOf("--root");
  const root = flag === -1 ? defaultRoot : resolve(argv[flag + 1] ?? "");
  try {
    const { scanned, skipped, findings } = await scanDeps(root);
    for (const name of skipped) console.log(`scan-deps: skipped ${name} (not in the repository)`);
    for (const f of findings) {
      console.log(`scan-deps: ${f.id} ${f.package}@${f.version} (${f.lockfile})`);
    }
    if (findings.length > 0) {
      console.error(
        `scan-deps: ${findings.length} known vulnerabilit${findings.length === 1 ? "y" : "ies"}`,
      );
      process.exit(1);
    }
    console.log(`scan-deps: ok (${scanned.join(", ")}: no known vulnerability)`);
  } catch (error) {
    console.error(`scan-deps: ${error.message}`);
    process.exit(2);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await main(process.argv);
}
