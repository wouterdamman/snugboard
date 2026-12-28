export const RULES: string[];
export function rulesInLine(line: string): string[];
export function findInText(text: string, excepted?: Set<string>): { line: number; rule: string }[];
export function exceptionProblems(
  exceptions: { file?: unknown; line?: unknown; reason?: unknown }[],
): string[];
