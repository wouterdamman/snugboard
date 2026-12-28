import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("../../../scripts/ci-changed.sh", import.meta.url));

function git(cwd: string, ...args: string[]): string {
  const r = spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...args], {
    cwd,
    encoding: "utf8",
  });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
}

function repo(): { dir: string; base: string } {
  const dir = mkdtempSync(join(tmpdir(), "ci-changed-"));
  git(dir, "init", "-q");
  mkdirSync(join(dir, "docs"));
  writeFileSync(join(dir, "docs/a.md"), "a");
  git(dir, "add", "-A");
  git(dir, "commit", "-qm", "base");
  const base = git(dir, "rev-parse", "HEAD");
  writeFileSync(join(dir, "docs/b.md"), "b");
  git(dir, "add", "-A");
  git(dir, "commit", "-qm", "docs only");
  return { dir, base };
}

function run(dir: string, base: string | undefined, pattern: string): string {
  const env: NodeJS.ProcessEnv = { ...process.env, BASE_SHA: base };
  delete env.GITHUB_OUTPUT;
  const r = spawnSync("/bin/bash", [SCRIPT, pattern], { cwd: dir, env, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
}

test("a change outside the pattern means run=false", () => {
  const { dir, base } = repo();
  try {
    assert.equal(run(dir, base, "^frontend/"), "run=false");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a change inside the pattern means run=true", () => {
  const { dir, base } = repo();
  try {
    assert.equal(run(dir, base, "^docs/"), "run=true");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("an unknown, empty or all-zero base runs everything", () => {
  const { dir } = repo();
  try {
    for (const base of [
      "1234567890123456789012345678901234567890",
      "0000000000000000000000000000000000000000",
      "",
      undefined,
    ]) {
      assert.equal(run(dir, base, "^never-matches/"), "run=true", `base ${String(base)}`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
