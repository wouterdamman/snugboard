// Proves that the lint rules of decision 0005 bite: every bad fixture must fail,
// the good fixture must pass. Runs in a temporary copy, because the real
// configuration does not include lint/fixtures.
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const biome = join(root, "node_modules/.bin/biome");
const work = mkdtempSync(join(tmpdir(), "snugboard-lint-"));
let failed = 0;

try {
  cpSync(join(root, "lint"), join(work, "lint"), { recursive: true });
  const config = JSON.parse(readFileSync(join(root, "biome.json"), "utf8"));
  delete config.$schema;
  delete config.vcs;
  config.files = { includes: ["lint/fixtures/*.ts"] };
  writeFileSync(join(work, "biome.json"), JSON.stringify(config));

  for (const name of readdirSync(join(work, "lint/fixtures")).sort()) {
    const result = spawnSync(biome, ["lint", `lint/fixtures/${name}`], {
      cwd: work,
      encoding: "utf8",
    });
    const shouldFail = name.startsWith("bad-");
    const ok = shouldFail ? result.status !== 0 : result.status === 0;
    if (!ok) failed += 1;
    console.log(`${ok ? "ok  " : "FAIL"} ${name} ${shouldFail ? "(must fail)" : "(must pass)"}`);
    if (!ok) console.log(result.stdout + result.stderr);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}

if (failed > 0) {
  console.error(`lint self-test: ${failed} fixture(s) behaved wrongly`);
  process.exit(1);
}
