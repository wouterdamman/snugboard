export interface Meta {
  outputs: Record<
    string,
    {
      bytes: number;
      imports: { path: string; kind: string }[];
      inputs: Record<string, { bytesInOutput: number }>;
    }
  >;
}
export interface FirstLoad {
  files: number;
  total: number;
  product: number;
  demo: number;
  libraries: number;
  sources: string[];
}
export const LIMITS: { panelBytes: number; productBytes: number };
export const ON_DEMAND: RegExp[];
export function firstLoad(meta: Meta, entryName: string): FirstLoad;
export function sizeProblems(panelBytes: number, load: FirstLoad): string[];
