import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  digestMatches,
  PLATFORMS,
  platformKey,
  sha256Hex,
  tableProblems,
} from "../../../scripts/fetch-tool-lib.mjs";

const ABC_SHA256 = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
const TOOLS_JSON = new URL("../../../scripts/tools.json", import.meta.url);

test("the SHA-256 of a known input is the published digest", () => {
  assert.equal(sha256Hex(Buffer.from("abc")), ABC_SHA256);
});

test("a digest matches itself, in any letter case", () => {
  assert.equal(digestMatches(ABC_SHA256, ABC_SHA256), true);
  assert.equal(digestMatches(ABC_SHA256, ABC_SHA256.toUpperCase()), true);
});

test("a digest that differs in one character does not match", () => {
  const flipped = `${ABC_SHA256.slice(0, 63)}${ABC_SHA256.endsWith("a") ? "b" : "a"}`;
  assert.equal(digestMatches(ABC_SHA256, flipped), false);
});

test("a malformed expected digest never matches (fails closed)", () => {
  assert.equal(digestMatches(ABC_SHA256, ""), false);
  assert.equal(digestMatches(ABC_SHA256, "abc"), false);
  assert.equal(digestMatches(ABC_SHA256, `${ABC_SHA256.slice(0, 63)}g`), false);
  assert.equal(digestMatches(ABC_SHA256, `${ABC_SHA256}0`), false);
  assert.equal(digestMatches(ABC_SHA256, undefined as unknown as string), false);
});

test("a missing actual digest never matches", () => {
  assert.equal(digestMatches(undefined as unknown as string, ABC_SHA256), false);
});

test("the platforms of tools.json map from node's platform and arch", () => {
  assert.deepEqual([...PLATFORMS], ["darwin-arm64", "linux-x64"]);
  assert.equal(platformKey("darwin", "arm64"), "darwin-arm64");
  assert.equal(platformKey("linux", "x64"), "linux-x64");
  assert.throws(() => platformKey("win32", "x64"), /no pinned tool for win32-x64/);
  assert.throws(() => platformKey("linux", "arm64"), /no pinned tool for linux-arm64/);
});

test("the committed pin table is valid: every tool, every platform, a 64-hex sha256", () => {
  const table: unknown = JSON.parse(readFileSync(TOOLS_JSON, "utf8"));
  assert.deepEqual(tableProblems(table), []);
  assert.deepEqual(Object.keys(table as object).sort(), ["actionlint", "gitleaks", "osv-scanner"]);
});

test("a pin table with a bad digest, a missing platform or a foreign URL is refused", () => {
  const table = JSON.parse(readFileSync(TOOLS_JSON, "utf8"));
  table.gitleaks.platforms["linux-x64"].sha256 = "not-a-digest";
  delete table.actionlint.platforms["darwin-arm64"];
  table["osv-scanner"].platforms["darwin-arm64"].url = "https://example.invalid/osv-scanner";
  const problems = tableProblems(table);
  assert.equal(problems.length, 3);
  assert.ok(problems.some((p) => p.startsWith("gitleaks linux-x64: sha256")));
  assert.ok(problems.some((p) => p === "actionlint: no darwin-arm64 entry"));
  assert.ok(problems.some((p) => p.startsWith("osv-scanner darwin-arm64: url")));
});
