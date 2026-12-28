export const PLATFORMS: readonly string[];
export function platformKey(platform: string, arch: string): string;
export function sha256Hex(bytes: Uint8Array): string;
export function digestMatches(actual: string, expected: string): boolean;
export function tableProblems(table: unknown): string[];
