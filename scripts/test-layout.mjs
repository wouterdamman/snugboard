// The one definition of where tests live. The unit runner, the Playwright
// config and the guard all read it, so they cannot drift apart.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

export const UNIT_RE = /^frontend\/tests\/unit\/(?:.+\/)?[^/]+\.test\.ts$/;
export const BROWSER_RE = /^frontend\/tests\/browser\/(?:.+\/)?[^/]+\.spec\.ts$/;
// Anything that looks like a test file, in any script extension.
export const LOOKS_LIKE_TEST_RE = /\.(?:test|spec)\.[cm]?[jt]sx?$/;

/** Tracked files plus untracked files that are not ignored (node_modules and so on are ignored). */
export function repoFiles(cwd) {
  const out = execFileSync(
    "git",
    ["ls-files", "--cached", "--others", "--exclude-standard", "-z"],
    { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  // A tracked file that was deleted in the working tree is still listed by git.
  return out
    .split("\0")
    .filter(Boolean)
    .filter((f) => existsSync(join(cwd, f)));
}

export const unitFiles = (files) => files.filter((f) => UNIT_RE.test(f)).sort();
export const browserFiles = (files) => files.filter((f) => BROWSER_RE.test(f)).sort();

const BROWSER_DIR = "frontend/tests/browser/";
const FIXTURES = `${BROWSER_DIR}fixtures.ts`;
const ALLOW_USERS = new Set([FIXTURES, `${BROWSER_DIR}outside-calls.spec.ts`]);

/**
 * Browser specs must take `test` from ./fixtures.ts, which carries the guard against outside
 * requests. Returns one message per file that could bypass it:
 * - any use of "@playwright/test" in a spec other than a type-only import;
 * - any use of allowOutsideRequests outside fixtures.ts and outside-calls.spec.ts.
 * `read(path)` returns the text of a file.
 */
export function findGuardBypasses(files, read) {
  const problems = [];
  for (const file of files) {
    if (!file.startsWith(BROWSER_DIR) || !/\.ts$/.test(file)) continue;
    const text = read(file);
    if (BROWSER_RE.test(file)) {
      for (const [index, line] of text.split("\n").entries()) {
        if (line.includes("@playwright/test") && !/^\s*import\s+type\b/.test(line)) {
          problems.push(
            `${file}:${index + 1} uses @playwright/test directly. Import test and expect from ./fixtures.ts, so the outside-request guard runs. Only "import type" is allowed`,
          );
        }
      }
    }
    if (!ALLOW_USERS.has(file) && text.includes("allowOutsideRequests")) {
      problems.push(`${file} uses allowOutsideRequests, which only outside-calls.spec.ts may use`);
    }
  }
  return problems;
}
