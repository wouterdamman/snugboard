import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { checkWorkflow } from "../../../scripts/check-workflows-lib.mjs";

const fixtures = new URL("./fixtures/workflows/", import.meta.url);
const cli = fileURLToPath(new URL("../../../scripts/check-workflows.mjs", import.meta.url));
const read = (name: string) => readFileSync(new URL(name, fixtures), "utf8");
const rulesOf = (name: string, text: string) =>
  [...new Set(checkWorkflow(name, text).map((p) => p.rule))].sort();

// One planted bad workflow per rule. Each file breaks only its own rule.
const planted: Record<string, string> = {
  "bad-pull-request-target.yml": "pull-request-target",
  "bad-no-top-permissions.yml": "top-permissions",
  "bad-top-write.yml": "write-permission",
  "bad-job-write-no-reason.yml": "write-permission",
  "bad-secrets.yml": "secrets",
  "bad-publish.yml": "publish",
  "bad-no-timeout.yml": "timeout",
  "bad-run-expression.yml": "run-expression",
  "bad-runs-on-self-hosted.yml": "runs-on",
  "bad-runs-on-list.yml": "runs-on",
  "bad-runs-on-expression.yml": "runs-on",
  "bad-runs-on-latest.yml": "runs-on",
  "bad-pin-tag.yml": "pin",
  "bad-pin-no-comment.yml": "pin",
  "bad-upload-no-reason.yml": "publish",
  "bad-upload-retention.yml": "publish",
  "bad-upload-no-retention.yml": "publish",
};

test("the good workflow is clean", () => {
  assert.deepEqual(checkWorkflow("good.yml", read("good.yml")), []);
});

test("every planted bad workflow is reported with its rule", () => {
  for (const [name, rule] of Object.entries(planted)) {
    assert.deepEqual(rulesOf(name, read(name)), [rule], name);
  }
});

test("every fixture has an expected rule, so a new fixture cannot go untested", () => {
  const files = readdirSync(fixtures).filter((f) => !f.startsWith("good"));
  assert.deepEqual(files.sort(), Object.keys(planted).sort());
});

test("every rule has a planted case", () => {
  const rules = new Set(Object.values(planted));
  for (const rule of [
    "pin",
    "pull-request-target",
    "top-permissions",
    "write-permission",
    "secrets",
    "publish",
    "timeout",
    "run-expression",
    "runs-on",
  ]) {
    assert.ok(rules.has(rule), rule);
  }
});

test("problems carry the file and the line", () => {
  const [problem] = checkWorkflow("x.yml", read("bad-pull-request-target.yml"));
  assert.equal(problem?.file, "x.yml");
  assert.equal(problem?.line, 3);
});

test("a uses line needs a 40 hex pin and a version comment", () => {
  const head =
    "permissions:\n  contents: read\njobs:\n  a:\n    runs-on: ubuntu-24.04\n    timeout-minutes: 5\n    steps:\n";
  const ok = `${head}      - uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0\n`;
  assert.deepEqual(checkWorkflow("a.yml", ok), []);
  const quoted = `${head}      - uses: "actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce" # v7.2.0\n`;
  assert.deepEqual(checkWorkflow("a.yml", quoted), []);
  const shortSha = `${head}      - uses: actions/setup-node@8fccf15 # v7.2.0\n`;
  assert.deepEqual(rulesOf("a.yml", shortSha), ["pin"]);
});

test("a job-level write with an empty reason is reported", () => {
  const text = [
    "permissions:",
    "  contents: read",
    "jobs:",
    "  a:",
    "    runs-on: ubuntu-24.04",
    "    timeout-minutes: 5",
    "    permissions:",
    "      contents: write # write:",
  ].join("\n");
  assert.deepEqual(rulesOf("w.yml", text), ["write-permission"]);
});

test("a write-all at top level is reported even with a reason comment", () => {
  const text =
    "permissions: write-all # write: because\njobs:\n  a:\n    runs-on: ubuntu-24.04\n    timeout-minutes: 5\n";
  assert.deepEqual(rulesOf("w.yml", text), ["write-permission"]);
});

test("publishing text inside a run block is reported", () => {
  const text = [
    "permissions:",
    "  contents: read",
    "jobs:",
    "  a:",
    "    runs-on: ubuntu-24.04",
    "    timeout-minutes: 5",
    "    steps:",
    "      - run: |",
    "          echo start",
    "          npm publish --access public",
    "          echo done",
  ].join("\n");
  assert.deepEqual(rulesOf("p.yml", text), ["publish"]);
});

test("a secrets key is reported, a secrets word in a plain value is not", () => {
  const key =
    "permissions:\n  contents: read\njobs:\n  a:\n    runs-on: ubuntu-24.04\n    timeout-minutes: 5\n    secrets: inherit\n";
  assert.deepEqual(rulesOf("s.yml", key), ["secrets"]);
  const word =
    "permissions:\n  contents: read\njobs:\n  a:\n    runs-on: ubuntu-24.04\n    timeout-minutes: 5\n    steps:\n      - run: cat secrets.txt\n";
  assert.deepEqual(rulesOf("s.yml", word), []);
});

test("an attacker-controlled expression is fine in env and reported in run", () => {
  const head =
    "permissions:\n  contents: read\njobs:\n  a:\n    runs-on: ubuntu-24.04\n    timeout-minutes: 5\n    steps:\n";
  const viaEnv = `${head}      - env:\n          T: \${{ github.event.issue.title }}\n        run: echo "$T"\n`;
  assert.deepEqual(checkWorkflow("e.yml", viaEnv), []);
  const inRun = `${head}      - run: |\n          echo \${{ github.event.commits[0].message }}\n`;
  assert.deepEqual(rulesOf("e.yml", inRun), ["run-expression"]);
});

test("the CLI exits 0 with a message when there are no workflow files", () => {
  const dir = mkdtempSync(join(tmpdir(), "check-workflows-"));
  try {
    writeFileSync(join(dir, "notes.txt"), "not a workflow\n");
    const result = spawnSync(process.execPath, [cli, dir], { encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /no workflow files/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the CLI exits 1 on the planted workflows", () => {
  const result = spawnSync(process.execPath, [cli, fileURLToPath(fixtures)], { encoding: "utf8" });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /\[pin\]/);
  assert.match(result.stderr, /\[run-expression\]/);
  assert.doesNotMatch(result.stderr, /good\.yml/);
});

test("the real workflows pass", () => {
  const result = spawnSync(process.execPath, [cli], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
});

test("the one allowed upload is clean with a reason and a short retention", () => {
  assert.deepEqual(checkWorkflow("good-upload.yml", read("good-upload.yml")), []);
});

test("an upload is reported without a reason, with a long retention or without retention", () => {
  for (const name of [
    "bad-upload-no-reason.yml",
    "bad-upload-retention.yml",
    "bad-upload-no-retention.yml",
  ]) {
    const problems = checkWorkflow(name, read(name));
    assert.equal(problems.length, 1, name);
    assert.equal(problems[0]?.rule, "publish", name);
  }
});
