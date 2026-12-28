#!/usr/bin/env node
// Lints .github/workflows with actionlint (pinned and checksum-verified, see scripts/tools.json).
// Usage: node scripts/scan-workflows.mjs [--root <dir>]
// Exit 0: clean. Exit 1: findings. Exit 2: the scanner or the setup failed.
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { toolPath } from "./tool-path.mjs";

const defaultRoot = fileURLToPath(new URL("..", import.meta.url));

async function main(argv) {
  const flag = argv.indexOf("--root");
  const root = flag === -1 ? defaultRoot : resolve(argv[flag + 1] ?? "");
  const dir = join(root, ".github/workflows");
  const files = existsSync(dir)
    ? readdirSync(dir)
        .filter((name) => /\.ya?ml$/.test(name))
        .sort()
        .map((name) => join(dir, name))
    : [];
  if (files.length === 0) {
    console.log("scan-workflows: no workflow files");
    return;
  }
  try {
    const actionlint = await toolPath("actionlint");
    const result = spawnSync(actionlint, ["-no-color", ...files], { cwd: root, encoding: "utf8" });
    if (result.error || (result.status !== 0 && result.status !== 1)) {
      throw new Error(`actionlint failed (exit ${result.status ?? "none"})`);
    }
    if (result.status === 1) {
      console.log(result.stdout.trim());
      console.error("scan-workflows: actionlint found problems");
      process.exit(1);
    }
    console.log(`scan-workflows: ok (${files.length} workflow files, actionlint)`);
  } catch (error) {
    console.error(`scan-workflows: ${error.message}`);
    process.exit(2);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await main(process.argv);
}
