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
