import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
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

function put(dir: string, path: string): void {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), path);
}

/** A repository whose second commit changes `changed`, relative to the first. */
function repo(changed: string[]): { dir: string; base: string } {
  const dir = mkdtempSync(join(tmpdir(), "ci-changed-"));
  git(dir, "init", "-q");
  put(dir, "base.txt");
  git(dir, "add", "-A");
  git(dir, "commit", "-qm", "base");
  const base = git(dir, "rev-parse", "HEAD");
  for (const path of changed) put(dir, path);
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "--allow-empty", "-m", "change");
  return { dir, base };
}

function run(dir: string, base: string | undefined, args: string[] = [], path?: string): string {
  const env: NodeJS.ProcessEnv = { ...process.env, BASE_SHA: base };
  delete env.GITHUB_OUTPUT;
  if (path) env.PATH = `${path}:${process.env.PATH}`;
  const r = spawnSync("/bin/bash", [SCRIPT, ...args], { cwd: dir, env, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
}

function skipped(changed: string[]): boolean {
  const { dir, base } = repo(changed);
  try {
    return run(dir, base) === "run=false";
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("only harmless files: the checks are skipped", () => {
  assert.equal(skipped(["docs/notes.md"]), true);
  assert.equal(skipped(["docs/decisions/0012-x.md", "README.md", "CONTRIBUTING.md"]), true);
  assert.equal(skipped(["frontend/src/README.md", "LICENSE"]), true);
  assert.equal(skipped([".github/ISSUE_TEMPLATE/bug.yml"]), true);
});

test("the design guide is checked against the tokens, so it runs the checks", () => {
  assert.equal(skipped(["docs/design-guide.md"]), false);
  assert.equal(skipped(["docs/notes.md", "docs/design-guide.md"]), false);
});

test("any other file, a new folder included, runs the checks", () => {
  for (const path of [
    "frontend/src/panel.ts",
    "custom_components/snugboard/store.py",
    "newfolder/anything.txt",
    ".gitleaks.toml",
    "scans/fixtures/x.json",
    "hacs.json",
    "schema/x.json",
    ".github/workflows/checks.yml",
    "package.json",
  ]) {
    assert.equal(skipped([path]), false, path);
  }
  assert.equal(skipped(["docs/notes.md", "newfolder/anything.txt"]), false);
});

test("--only runs when a file matches and skips when none does", () => {
  const { dir, base } = repo(["docs/notes.md"]);
  try {
    assert.equal(run(dir, base, ["--only", "^frontend/"]), "run=false");
    assert.equal(run(dir, base, ["--only", "^docs/"]), "run=true");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("an unknown, empty or all-zero base runs everything", () => {
  const { dir } = repo(["docs/notes.md"]);
  try {
    for (const base of [
      "1234567890123456789012345678901234567890",
      "0000000000000000000000000000000000000000",
      "",
      undefined,
    ]) {
      assert.equal(run(dir, base), "run=true", `base ${String(base)}`);
      assert.equal(
        run(dir, base, ["--only", "^never-matches/"]),
        "run=true",
        `only, base ${String(base)}`,
      );
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("an empty diff runs everything", () => {
  const { dir } = repo([]);
  try {
    const head = git(dir, "rev-parse", "HEAD");
    assert.equal(run(dir, head), "run=true");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("when git diff itself fails, everything runs (not a silent skip)", () => {
  const { dir, base } = repo(["docs/notes.md"]);
  const shim = mkdtempSync(join(tmpdir(), "ci-shim-"));
  try {
    const real = spawnSync("which", ["git"], { encoding: "utf8" }).stdout.trim();
    writeFileSync(
      join(shim, "git"),
      `#!/bin/bash\nif [ "$1" = "diff" ]; then echo "fatal: planted failure" >&2; exit 128; fi\nexec ${real} "$@"\n`,
    );
    chmodSync(join(shim, "git"), 0o755);
    assert.equal(run(dir, base, [], shim), "run=true");
    assert.equal(run(dir, base, ["--only", "^never-matches/"], shim), "run=true");
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(shim, { recursive: true, force: true });
  }
});
