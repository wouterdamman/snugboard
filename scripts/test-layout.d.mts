export const UNIT_RE: RegExp;
export const BROWSER_RE: RegExp;
export const LOOKS_LIKE_TEST_RE: RegExp;
export function repoFiles(cwd: string): string[];
export function unitFiles(files: string[]): string[];
export function browserFiles(files: string[]): string[];
export function findGuardBypasses(files: string[], read: (path: string) => string): string[];
