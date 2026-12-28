export interface LicenseException {
  /** Exact name@version, for example "axe-core@4.14.1". */
  package: string;
  /** The licence text this exception covers; it stops applying when the licence changes. */
  license: string;
  reason: string;
}

export interface LicenseConfig {
  allowlist: readonly string[];
  exceptions: readonly LicenseException[];
}

export interface PackageInfo {
  name: string;
  version: string;
  /** Licence text as declared, or null when the package declares none we can read. */
  expression: string | null;
  /** Why there is no expression; "" when there is one. */
  note: string;
  kind?: "js" | "py";
}

export interface CheckResult {
  key: string;
  name: string;
  version: string;
  kind?: "js" | "py";
  expression: string | null;
  ok: boolean;
  /** Why it failed; "" when ok. */
  why: string;
  /** The reason of the exception that let it pass, or null. */
  excepted: string | null;
}

export interface CheckReport {
  results: CheckResult[];
  problems: string[];
}

export type LicenseNode =
  | { type: "id"; id: string }
  | { type: "with"; id: string; exception: string }
  | { type: "and"; left: LicenseNode; right: LicenseNode }
  | { type: "or"; left: LicenseNode; right: LicenseNode };

export const KNOWN_SPDX: ReadonlySet<string>;
export const CLASSIFIER_SPDX: ReadonlyMap<string, string>;
export function parseExpression(text: string): { ast: LicenseNode } | { error: string };
export function checkExpression(
  text: string | null | undefined,
  allowlist: readonly string[],
): { ok: boolean; why: string };
export function jsPackageInfo(json: unknown): PackageInfo;
export function pyPackageInfo(text: string): PackageInfo;
export function configProblems(config: unknown): string[];
export function checkPackages(infos: readonly PackageInfo[], config: LicenseConfig): CheckReport;
export function summariseCounts(results: readonly CheckResult[]): [string, number][];
export const NONE_DECLARED: string;
export function shippedProblems(
  inputPaths: string[],
  legalText: string,
  exceptions: { package: string }[],
): string[];
