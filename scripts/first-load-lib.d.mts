export interface Meta {
  outputs: Record<
    string,
    {
      bytes: number;
      entryPoint?: string;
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
export const LIMITS: {
  panelBytes: number;
  restFileBytes: number;
  editFileBytes: number;
  productBytes: number;
  cardFileBytes: number;
  historyFileBytes: number;
};
export const ON_DEMAND_ENTRIES: { cards: string; history: string };
export interface OnDemand {
  cards: number;
  history: number;
}
export function wordBytes(meta: Meta, entries: string[]): number;
export function onDemandBytes(meta: Meta, entryName: string): OnDemand;
export const ON_DEMAND: RegExp[];
export function firstLoad(meta: Meta, entryName: string): FirstLoad;
export function sizeProblems(panelBytes: number, load: FirstLoad, fetched?: OnDemand): string[];
