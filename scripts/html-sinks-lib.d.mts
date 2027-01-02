export function stripComments(text: string): string;
export function litTemplates(text: string): { body: string; line: number }[];
export const STORAGE_FILE: string;
export const FOLDS_FILE: string;
export const START_SOURCE: string;
export const DOWNLOAD_SOURCE: string;
export function scan(text: string, file?: string): { line: number; message: string }[];
export function unlistedPlugins(grits: string[], biomeJsonText: string): string[];
