export interface FloorHit {
  line: number;
  name: string;
  browsers: string[];
  message: string;
}

export interface FloorIndex {
  js: Map<string, string[]>;
  cssProperties: Map<string, string[]>;
  cssSelectors: Map<string, string[]>;
  cssAtRules: Map<string, string[]>;
  cssFunctions: Map<string, string[]>;
  flexGap: string[];
}

export const FLOOR: Readonly<Record<string, string>>;
export function compareVersions(a: string, b: string): number;
export function unsupportedBrowsers(
  support: unknown,
  floor?: Readonly<Record<string, string>>,
): string[];
export function isUnsupportedAtFloor(support: unknown): boolean;
export function buildIndex(data: unknown): FloorIndex;
export function floorIndex(): FloorIndex;
export interface ScanOptions {
  /** Names declared in any of our files (see declaredNamesIn). */
  declaredMembers?: ReadonlySet<string>;
}
export function declaredNamesIn(text: string): Set<string>;
export function scan(
  text: string,
  kind: "ts" | "css",
  index?: FloorIndex,
  options?: ScanOptions,
): FloorHit[];
export function nodeOnlyProblems(list: unknown): string[];
export function nodeOnlyLeaks(
  metafile: { inputs: Readonly<Record<string, unknown>> },
  listed: readonly string[],
): string[];
