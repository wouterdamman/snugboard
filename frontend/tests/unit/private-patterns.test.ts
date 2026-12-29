import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  exceptionProblems,
  findInText,
  rulesInLine,
} from "../../../scripts/private-patterns-lib.mjs";

// The values are built from parts, so this file does not contain a private-looking value itself
// and the scan of the tree stays clean without an exception.
const dot = (...p: (string | number)[]) => p.join(".");
const colon = (...p: string[]) => p.join(":");

const bad: [string, string, string][] = [
  ["10/8", "host is " + dot(10, 99, 99, 99), "private-ipv4"],
  ["172.16/12", "x " + dot(172, 20, 1, 1), "private-ipv4"],
  ["192.168/16", "x " + dot(192, 168, 1, 50) + ":8123", "private-ipv4"],
  ["link-local", dot(169, 254, 3, 4), "private-ipv4"],
  ["CGNAT", dot(100, 64, 0, 1), "private-ipv4"],
  ["ULA", "addr " + colon("fd12", "3456", "789a", "1", "", "1"), "private-ipv6"],
  ["link-local v6", "addr " + colon("fe80", "", "1"), "private-ipv6"],
  ["MAC colon", "mac " + colon("aa", "bb", "cc", "11", "22", "33"), "mac-address"],
  ["MAC dash", "mac " + ["aa", "bb", "cc", "11", "22", "33"].join("-"), "mac-address"],
  [
    "JWT-like",
    "t=" + ["eyJhbGciOiJIUzI1NiJ9", "eyJzdWIiOiIxMjM0NTY3ODkwIn0", "abcdEFGH1234"].join("."),
    "jwt-like-token",
  ],
  ["coordinates", "at " + dot(52, 37012) + ", " + dot(4, 89123), "coordinates"],
  ["negative coordinates", "at " + dot(-33, 86881) + "; " + dot(151, 20929), "coordinates"],
  ["e-mail", "mail " + ["jane", "family-name.nl"].join("@"), "email-address"],
];

const good: [string, string][] = [
  ["loopback", dot(127, 0, 0, 1) + " and ::1"],
  ["documentation v4", dot(192, 0, 2, 10) + " " + dot(198, 51, 100, 7) + " " + dot(203, 0, 113, 9)],
  ["public address", dot(8, 8, 8, 8)],
  ["documentation v6", "addr " + colon("2001", "db8", "", "1")],
  ["version string", "pnpm@9.15.9 and 1.2.3 and 10.2.3"],
  ["short decimals", "at " + dot(52, 37) + ", " + dot(4, 89)],
  [
    "example mail",
    "mail " + ["jane", "example.com"].join("@") + " " + ["a", "host.invalid"].join("@"),
  ],
  ["noreply", ["12345+name", "users.noreply.github.com"].join("@")],
  ["scoped package", "@axe-core/playwright and @lit/reactive-element"],
  ["hex word", "deadbeef:cafe"],
];

for (const [name, text, rule] of bad) {
  test(`reported: ${name}`, () => {
    assert.deepEqual(rulesInLine(text), [rule]);
  });
}
for (const [name, text] of good) {
  test(`allowed: ${name}`, () => {
    assert.deepEqual(rulesInLine(text), []);
  });
}

test("findInText gives the line and the rule, never the text", () => {
  const found = findInText(["fine", "x " + dot(10, 99, 99, 99), "fine"].join("\n"));
  assert.deepEqual(found, [{ line: 2, rule: "private-ipv4" }]);
  assert.equal(JSON.stringify(found).includes("99"), false);
});

test("an exception by the exact line text silences it, a different line does not", () => {
  const line = "x " + dot(10, 99, 99, 99);
  assert.deepEqual(findInText(line, new Set([line])), []);
  assert.equal(findInText(line + " more", new Set([line])).length, 1);
});

test("an exception without a reason or without a line is a config problem", () => {
  assert.equal(exceptionProblems([{ file: "a", line: "x", reason: "ok" }]).length, 0);
  assert.equal(exceptionProblems([{ file: "a", line: "x" }]).length, 1);
  assert.equal(exceptionProblems([{ file: "a", reason: "r" }]).length, 1);
});

// The CLI on a throwaway repository: a planted value in a document, in a commit message, in the
// added lines of a range, and in the pull request text. The output must not show the value.
const cli = fileURLToPath(new URL("../../../scripts/scan-private-patterns.mjs", import.meta.url));
function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...args], {
    cwd,
    encoding: "utf8",
  }).trim();
}

test("the CLI reports tree, range and pull request text, and prints no value", () => {
  const dir = mkdtempSync(join(tmpdir(), "private-patterns-"));
  try {
    const value = dot(10, 99, 99, 99);
    git(dir, "init", "-q");
    writeFileSync(join(dir, "a.md"), "clean\n");
    git(dir, "add", "-A");
    git(dir, "commit", "-qm", "base");
    const base = git(dir, "rev-parse", "HEAD");
    writeFileSync(join(dir, "doc.md"), `line one\nthe router is ${value}\n`);
    git(dir, "add", "-A");
    git(dir, "commit", "-qm", `message mentions ${value}`);
    const run = (env: Record<string, string>, ...args: string[]) =>
      spawnSync(process.execPath, [cli, "--root", dir, ...args], {
        encoding: "utf8",
        env: { PATH: process.env.PATH ?? "", ...env },
      });

    const clean = run({}, "--tree-only");
    assert.equal(clean.status, 1);
    assert.match(clean.stdout, /private-ipv4 doc\.md:2/);

    const range = run({
      BASE_SHA: base,
      HEAD_SHA: "HEAD",
      PR_TITLE: "fine",
      PR_BODY: `a\nrouter ${value}`,
    });
    assert.equal(range.status, 1);
    assert.match(range.stdout, /private-ipv4 doc\.md:2/);
    assert.match(range.stdout, /private-ipv4 doc\.md:2 \(added\)/);
    assert.match(range.stdout, /commit [0-9a-f]{10} message:1/);
    assert.match(range.stdout, /pull request body:2/);
    assert.equal((range.stdout + range.stderr).includes(value), false);
    // Not even a part of it. The commit ids are random and can hold "99" themselves.
    const words = (range.stdout + range.stderr).replace(/commit [0-9a-f]{10}/g, "commit");
    assert.equal(words.includes("99"), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the CLI reads title and body from the event file, as the runner provides it", () => {
  const dir = mkdtempSync(join(tmpdir(), "private-patterns-"));
  try {
    git(dir, "init", "-q");
    writeFileSync(join(dir, "a.md"), "clean\n");
    git(dir, "add", "-A");
    git(dir, "commit", "-qm", "base");
    const event = join(dir, "event.json");
    const value = dot(10, 99, 99, 99);
    writeFileSync(event, JSON.stringify({ pull_request: { title: "t", body: `at ${value}` } }));
    const run = () =>
      spawnSync(process.execPath, [cli, "--root", dir], {
        encoding: "utf8",
        env: { PATH: process.env.PATH ?? "", GITHUB_EVENT_PATH: event },
      });
    const red = run();
    assert.equal(red.status, 1);
    assert.match(red.stdout, /private-ipv4 pull request body:1/);
    assert.equal((red.stdout + red.stderr).includes("99"), false);
    writeFileSync(event, JSON.stringify({ pull_request: { title: "t", body: null } }));
    assert.equal(run().status, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the CLI is green on a clean repository", () => {
  const dir = mkdtempSync(join(tmpdir(), "private-patterns-"));
  try {
    git(dir, "init", "-q");
    writeFileSync(join(dir, "a.md"), "clean\n");
    git(dir, "add", "-A");
    git(dir, "commit", "-qm", "base");
    const r = spawnSync(process.execPath, [cli, "--root", dir], {
      encoding: "utf8",
      env: { PATH: process.env.PATH ?? "", PR_TITLE: "a title", PR_BODY: "a body" },
    });
    assert.equal(r.status, 0, r.stdout + r.stderr);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
