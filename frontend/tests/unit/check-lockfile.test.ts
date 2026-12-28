import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { checkPnpmLock, checkUvLock } from "../../../scripts/check-lockfile-lib.mjs";

const fixtures = new URL("./fixtures/locks/", import.meta.url);
const read = (name: string) => readFileSync(new URL(name, fixtures), "utf8");
const rulesOf = (problems: { rule: string }[]) => [...new Set(problems.map((p) => p.rule))].sort();

test("the good pnpm lock is clean", () => {
  assert.deepEqual(checkPnpmLock(read("pnpm-good.yaml")), []);
});

test("planted pnpm problems are reported with their rule", () => {
  assert.deepEqual(rulesOf(checkPnpmLock(read("pnpm-git-dependency.yaml"))), [
    "integrity",
    "resolution-source",
  ]);
  assert.deepEqual(rulesOf(checkPnpmLock(read("pnpm-tarball-url.yaml"))), ["resolution-source"]);
  assert.deepEqual(rulesOf(checkPnpmLock(read("pnpm-missing-integrity.yaml"))), ["integrity"]);
  assert.deepEqual(rulesOf(checkPnpmLock(read("pnpm-plain-http.yaml"))), ["url"]);
});

test("a pnpm package with a sha1 or non-sha512 integrity is reported", () => {
  const text = "packages:\n\n  a@1.0.0:\n    resolution: {integrity: sha1-AAAA}\n";
  assert.deepEqual(rulesOf(checkPnpmLock(text)), ["integrity"]);
});

test("a pnpm resolution in block form is read", () => {
  const text = [
    "packages:",
    "",
    "  a@1.0.0:",
    "    resolution:",
    "      integrity: sha512-AAAA",
    "      tarball: https://example.com/a.tgz",
    "    engines: {node: '>=20'}",
  ].join("\n");
  assert.deepEqual(rulesOf(checkPnpmLock(text)), ["resolution-source"]);
});

test("a pnpm lock with no packages is reported", () => {
  assert.deepEqual(rulesOf(checkPnpmLock("lockfileVersion: '9.0'\n")), ["packages"]);
});

test("the good uv lock is clean", () => {
  assert.deepEqual(checkUvLock(read("uv-good.lock")), []);
});

test("planted uv problems are reported with their rule", () => {
  assert.deepEqual(rulesOf(checkUvLock(read("uv-non-pypi-registry.lock"))), ["source"]);
  assert.deepEqual(rulesOf(checkUvLock(read("uv-wheel-without-hash.lock"))), ["hash"]);
  assert.deepEqual(rulesOf(checkUvLock(read("uv-plain-http.lock"))), ["url"]);
  assert.deepEqual(rulesOf(checkUvLock(read("uv-git-source.lock"))), ["source"]);
});

test("a uv lock with no packages is reported", () => {
  assert.deepEqual(rulesOf(checkUvLock("version = 1\n")), ["packages"]);
});

test("the real lock files pass", () => {
  const root = new URL("../../../", import.meta.url);
  assert.deepEqual(checkPnpmLock(readFileSync(new URL("pnpm-lock.yaml", root), "utf8")), []);
  assert.deepEqual(checkUvLock(readFileSync(new URL("uv.lock", root), "utf8")), []);
});
