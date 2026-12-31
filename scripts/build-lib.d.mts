export interface BuildMeta {
  outputs: Record<
    string,
    {
      bytes?: number;
      entryPoint?: string;
      imports: { path: string; kind: string }[];
    }
  >;
}
export const PANEL_FILE: string;
export const START_FILE: string;
export function startOptions(where: { entry: string; outdir: string }): object;
export const PANEL_META: string;
export const PANEL_DIR: string;
export const REST_ENTRY: string;
export const EDIT_ENTRY: string;
export const WORD_ENTRIES: Record<"rest" | "edit", string[]>;
export const PART_ENTRIES: Record<"rest" | "lamps" | "entries" | "climate" | "media", string>;
export const PARTS_PLACEHOLDER: string;
export const SHIPPED_NAME: RegExp;
export const CHUNK_NAME: RegExp;
export const FONT_NAME: RegExp;
export const FONT_LICENCES: readonly string[];
export const FONT_OPTIONS: { loader: { ".woff2": "file" }; assetNames: string };
export function shippedNames(meta: { outputs: Record<string, unknown> }): string[];
export function staticImports(outputs: BuildMeta["outputs"], start: string): Set<string>;
export function filesForPart(meta: BuildMeta, entryName: string, entryPoint: string): string[];
export function fillPlaceholder(text: string, placeholder: string, list: string): string;
export function partFiles(
  meta: BuildMeta,
  entryName: string,
  entries?: Record<string, string>,
): string;
export function folderProblems(onDisk: string[], listed: string[]): string[];
export function tightenStyles(source: string): string;
export function tightenPages(source: string): string;
export const tightStyles: import("esbuild").Plugin;
export function panelOptions(
  where: { entry: string; outdir: string },
  targets: string[],
): import("esbuild").BuildOptions & { metafile: true };
