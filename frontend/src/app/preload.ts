// Asks for all the files of a part of the page at once. A browser only finds a file when the file
// that imports it has arrived, so on a slow line a part would take one round trip per level of
// imports. The build fills in the lists (`__SB_PART_FILES__`, see scripts/build.mjs), as
// "rest:A,B;lamps:C" for chunk-A.js and so on; in a test there is no list and nothing happens. Only the entry is
// changed by that, so only the shell may import this file.
declare const __SB_PART_FILES__: string | undefined;

/** The addresses are relative to the file that holds this code, so they work from /snugboard_static/ and from the demo. */
export function preloadFiles(
  part: string,
  lists: string | undefined = typeof __SB_PART_FILES__ === "undefined"
    ? undefined
    : __SB_PART_FILES__,
  base: string = import.meta.url,
): void {
  for (const list of (lists ?? "").split(";")) {
    if (list.indexOf(`${part}:`) !== 0) continue;
    for (const name of list.slice(part.length + 1).split(",")) {
      // A name comes from our own build, never from the house. Importing only fetches and reads a
      // file; the real import afterwards finds it ready.
      if (name !== "") void import(new URL(`chunk-${name}.js`, base).href).catch(() => undefined);
    }
  }
}
