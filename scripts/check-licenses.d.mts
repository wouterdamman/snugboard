import type { CheckResult, PackageInfo } from "./check-licenses-lib.mjs";

export function readJsPackages(root: string): (PackageInfo & { kind: "js" })[];
export function readPyPackages(root: string): (PackageInfo & { kind: "py" })[];

export interface RepoScan {
  js: CheckResult[];
  py: CheckResult[];
  /** JavaScript packages named @playwright/... or playwright, playwright-core. */
  playwright: CheckResult[];
  problems: string[];
  results: CheckResult[];
}

/** Throws when the installed packages cannot be read. */
export function scanRepo(root: string): RepoScan;
