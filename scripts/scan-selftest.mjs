#!/usr/bin/env node
// Proves the security scans bite. Runs the scan CLIs on temporary copies of scans/fixtures/:
//   1. secrets: a git repo holding the fixture folder (ignored by .gitleaks.toml) and the same planted
//      fake key outside it. The scan must exit 1, flag the planted key in the working tree AND the
//      history, and must not flag the fixture folder.
//   2. deps: a folder with the fixture pnpm lock (lodash 4.17.15) as pnpm-lock.yaml. The scan must
//      exit 1 and name a known advisory.
// Exit 0 when both proofs hold, 1 otherwise.
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const fixtures = join(root, "scans/fixtures");
const work = mkdtempSync(join(tmpdir(), "snugboard-selftest-"));
let failed = 0;

function check(ok, label) {
  console.log(`${ok ? "ok  " : "FAIL"} ${label}`);
  if (!ok) failed += 1;
}

function run(script, dir) {
  return spawnSync(process.execPath, [join(root, "scripts", script), "--root", dir], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
}

function git(dir, args) {
  // Hooks are off in this throwaway repo only; the identity is a dummy used for this repo alone.
  const result = spawnSync(
    "git",
    [
      "-c",
      "core.hooksPath=/dev/null",
      "-c",
      "commit.gpgsign=false",
      "-c",
      "user.name=scan-selftest",
      "-c",
      "user.email=scan-selftest@invalid",
      ...args,
    ],
    { cwd: dir, encoding: "utf8" },
  );
  if (result.status !== 0) throw new Error(`git ${args[0]} failed in the self-test repo`);
}

try {
  // 1. Secrets.
  const repo = join(work, "secrets");
  mkdirSync(repo);
  git(repo, ["init", "-q"]);
  cpSync(fixtures, join(repo, "scans/fixtures"), { recursive: true });
  mkdirSync(join(repo, "planted"));
  copyFileSync(
    join(fixtures, "planted-fake-private-key.fixture.txt"),
    join(repo, "planted/planted-fake-private-key.fixture.txt"),
  );
  copyFileSync(join(root, ".gitleaks.toml"), join(repo, ".gitleaks.toml"));
  git(repo, ["add", "-A"]);
  git(repo, ["commit", "-q", "-m", "self-test: fixtures and one planted fake key"]);
  const secrets = run("scan-secrets.mjs", repo);
  const planted = "planted/planted-fake-private-key.fixture.txt";
  check(secrets.status === 1, `secrets: exit 1 on the planted fake key (got ${secrets.status})`);
  check(
    secrets.stdout.includes(`private-key ${planted}:`) && secrets.stdout.includes("(working tree)"),
    "secrets: the planted key is flagged in the working tree (file, line, rule id)",
  );
  check(
    secrets.stdout.includes(`private-key ${planted}:`) &&
      secrets.stdout.includes("(history, commit "),
    "secrets: the planted key is flagged in the git history",
  );
  check(
    !secrets.stdout.includes("scans/fixtures/"),
    "secrets: nothing under scans/fixtures/ is flagged",
  );
  check(!secrets.stdout.includes("FAKEFAKE"), "secrets: the matched text is not printed");

  // 1b. A "gitleaks:allow" comment must not hide the planted key, and a .gitleaksignore is refused.
  const allowRepo = join(work, "allow");
  mkdirSync(join(allowRepo, "planted"), { recursive: true });
  git(allowRepo, ["init", "-q"]);
  const keyText = readFileSync(join(fixtures, "planted-fake-private-key.fixture.txt"), "utf8");
  writeFileSync(
    join(allowRepo, "planted/key.txt"),
    keyText.replace(/(-----BEGIN[^\n]*)\n/, "$1 # gitleaks:allow\n"),
  );
  copyFileSync(join(root, ".gitleaks.toml"), join(allowRepo, ".gitleaks.toml"));
  git(allowRepo, ["add", "-A"]);
  git(allowRepo, ["commit", "-q", "-m", "self-test: key with an allow comment"]);
  const allowed = run("scan-secrets.mjs", allowRepo);
  check(
    allowed.status === 1 && allowed.stdout.includes("planted/key.txt"),
    `secrets: a gitleaks:allow comment does not hide the key (exit ${allowed.status})`,
  );
  writeFileSync(join(allowRepo, ".gitleaksignore"), "planted/key.txt:private-key:1\n");
  git(allowRepo, ["add", "-A"]);
  git(allowRepo, ["commit", "-q", "-m", "self-test: a gitleaksignore"]);
  const ignored = run("scan-secrets.mjs", allowRepo);
  check(
    ignored.status === 2 && ignored.stderr.includes(".gitleaksignore is not allowed"),
    `secrets: a .gitleaksignore is refused (exit ${ignored.status})`,
  );

  // 2. Dependencies.
  const lockDir = join(work, "deps");
  mkdirSync(lockDir);
  copyFileSync(
    join(fixtures, "planted-vulnerable-lodash.pnpm-lock.yaml"),
    join(lockDir, "pnpm-lock.yaml"),
  );
  const deps = run("scan-deps.mjs", lockDir);
  check(deps.status === 1, `deps: exit 1 on the vulnerable lodash fixture (got ${deps.status})`);
  check(
    /scan-deps: GHSA-\S+ lodash@4\.17\.15 \(pnpm-lock\.yaml\)/.test(deps.stdout),
    "deps: a known advisory for lodash@4.17.15 is named",
  );
} finally {
  rmSync(work, { recursive: true, force: true });
}

if (failed > 0) {
  console.error(`scan self-test: ${failed} proof(s) failed`);
  process.exit(1);
}
console.log(
  "scan self-test: ok (the secret scan and the dependency scan both turn red on their planted fixtures)",
);
