export const LONG_RANDOM_MIN: number;
export const ALLOWED_URLS: Set<string>;
export const FONT_SUMS: ReadonlyMap<string, string>;
export function fileProblems(name: string, data: Uint8Array): string[];
export function bundleProblems(name: string, text: string): string[];
