export const MANIFEST_DEPENDENCIES: string[];
export function flatten(value: unknown, prefix?: string): Map<string, string>;
export function translationTextProblems(name: string, json: unknown): string[];
export function translationShapeProblems(
  reference: unknown,
  translations: Record<string, unknown>,
): string[];
export function manifestProblems(manifest: Record<string, unknown>): string[];
