import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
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
  assert.equal(skipped(["frontend/src/README.md"]), true);
  assert.equal(skipped([".github/ISSUE_TEMPLATE/bug.yml"]), true);
});

test("the design guide is checked against the tokens, so it runs the checks", () => {
  assert.equal(skipped(["docs/design-guide.md"]), false);
  assert.equal(skipped(["docs/notes.md", "docs/design-guide.md"]), false);
});

test("the install guide is run by a test, so it runs the checks", () => {
  assert.equal(skipped(["docs/install-private.md"]), false);
  assert.equal(skipped(["docs/notes.md", "docs/install-private.md"]), false);
});

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const tracked = (): string[] => {
  const r = spawnSync("git", ["ls-files"], { cwd: ROOT, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim().split("\n");
};

/** Every document that a line of code names, between quotes or at the end of a quoted path. */
function documentsNamedIn(line: string, documents: readonly string[]): string[] {
  if (/^\s*(\/\/|#|\*|\/\*)/.test(line)) return [];
  const names = Array.from(line.matchAll(/["'`/]([\w.-]+)["'`]/g), (match) => match[1]);
  return documents.filter((path) => names.includes(basename(path)));
}

test("every document that code reads runs the checks: the list in ci-changed.sh is complete", () => {
  const files = tracked();
  const documents = files.filter((path) => /\.(md|txt|yml|yaml)$|^LICENSE$/.test(path));
  const readers = files.filter(
    (path) =>
      /\.(py|ts|mjs|js|sh)$/.test(path) && path !== "frontend/tests/unit/ci-changed.test.ts",
  );
  const read = new Set<string>();
  for (const reader of readers) {
    readFileSync(join(ROOT, reader), "utf8")
      .split("\n")
      .forEach((line, index) => {
        const named = documentsNamedIn(line, documents);
        for (const path of named) read.add(path);
        // Reading the whole folder cannot be checked here, so it is not allowed quietly.
        // docs/private/ is never in git, so it can never be a changed file.
        if (/^\s*(\/\/|#|\*|\/\*)/.test(line)) return;
        const rest = line.replace(/docs(\/|", ")private/g, "");
        if (!/["'`]docs(\/[^"'`]*)?["'`]/.test(rest)) return;
        assert.ok(
          named.some((path) => path.startsWith("docs/")),
          `${reader}:${index + 1} uses docs/ without naming one document: add it to ci-changed.sh and here`,
        );
      });
  }
  // The search itself works: these two are known.
  assert.ok(read.has("docs/design-guide.md"));
  assert.ok(read.has("docs/install-private.md"));
  for (const path of read) assert.equal(skipped([path]), false, path);
});

test("a document that is moved or deleted runs the checks", () => {
  for (const change of ["move", "delete"]) {
    const dir = mkdtempSync(join(tmpdir(), "ci-gone-"));
    try {
      git(dir, "init", "-q");
      put(dir, "docs/install-private.md");
      put(dir, "docs/linked.md");
      git(dir, "add", "-A");
      git(dir, "commit", "-qm", "base");
      const base = git(dir, "rev-parse", "HEAD");
      if (change === "move") {
        renameSync(join(dir, "docs/install-private.md"), join(dir, "docs/renamed.md"));
      } else rmSync(join(dir, "docs/linked.md"));
      git(dir, "add", "-A");
      git(dir, "commit", "-qm", change);
      assert.equal(run(dir, base), "run=true", change);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

test("any other file, a new folder included, runs the checks", () => {
  for (const path of [
    "frontend/src/panel.ts",
    "custom_components/snugboard/store.py",
    "newfolder/anything.txt",
    ".gitleaks.toml",
    "scans/fixtures/x.json",
    "hacs.json",
    "LICENSE",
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
