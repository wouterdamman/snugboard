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
export function scan(text: string, kind: "ts" | "css", index?: FloorIndex): FloorHit[];
