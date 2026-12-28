export const INFO_NAME: string;
export const REQUIRED: string[];
export const FORBIDDEN: RegExp[];
export function sha256(buf: Buffer): string;
export function safeName(name: string): boolean;
export function buildEntries(
  files: { path: string; data: Buffer }[],
  version: string,
): { info: object; entries: { path: string; data: Buffer }[] };
export function writeZip(entries: { path: string; data: Buffer }[]): Buffer;
export function readZip(buf: Buffer): { path: string; data: Buffer }[];
export function verifyPackage(buf: Buffer): string[];
