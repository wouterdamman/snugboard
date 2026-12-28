export function stripComments(text: string): string;
export function litTemplates(text: string): { body: string; line: number }[];
export function scan(text: string): { line: number; message: string }[];
export function unlistedPlugins(grits: string[], biomeJsonText: string): string[];
