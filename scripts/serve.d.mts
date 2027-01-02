export const CSP: string;
export const CHUNK: RegExp;
export function acceptsGzip(header?: string): boolean;
export const DEFAULT_PORT: number;
export function portFrom(env: Record<string, string | undefined>): number;
export function startServer(
  port: number,
  demo?: { html: Uint8Array; js: Uint8Array; chunks?: Map<string, Uint8Array> },
): import("node:http").Server;
export function panelChunks(base?: string): Promise<Set<string>>;
