export const CSP: string;
export const DEFAULT_PORT: number;
export function portFrom(env: Record<string, string | undefined>): number;
export function startServer(port: number): import("node:http").Server;
