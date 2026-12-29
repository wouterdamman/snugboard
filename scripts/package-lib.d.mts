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
export function verifyPackage(buf: Buffer, options?: { expected?: string[] }): string[];
export function selectFiles(input: {
  tracked: string[];
  onDisk: string[];
  build: string[];
  exclude: string[];
  ignoredDirs: string[];
}): { include: string[]; problems: string[] };
export function chunkProblems(built: { path: string; data: Buffer }[]): string[];
