#!/usr/bin/env node
// Builds the panel (pnpm build) and checks the built files that ship: the bundle and its
// licence file. Usage: node scripts/check-bundle.mjs [--no-build]
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { bundleProblems } from "./bundle-check-lib.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
if (!process.argv.includes("--no-build")) {
  const built = spawnSync(process.execPath, [join(root, "scripts/build.mjs")], { stdio: "ignore" });
  if (built.status !== 0) {
    console.error("check-bundle: the build failed");
    process.exit(2);
  }
}
const dir = join(root, "custom_components/snugboard/frontend");
const files = ["snugboard-panel.js", "snugboard-panel.js.LEGAL.txt"];
const problems = files.flatMap((name) =>
  bundleProblems(name, readFileSync(join(dir, name), "utf8")),
);
for (const p of problems) console.error(`check-bundle: ${p}`);
if (problems.length > 0) process.exit(1);
console.log(`check-bundle: ok (${files.join(", ")})`);
