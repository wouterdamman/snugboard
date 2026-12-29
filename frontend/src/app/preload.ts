// Asks for all the files of the rest of the page at once. A browser only finds a file when the
// file that imports it has arrived, so on a slow line the rest would take one round trip per level
// of imports. The build fills in the list (`__SB_REST_FILES__`, see scripts/build.mjs); without a
// part on demand, or in a test, it is empty and nothing happens.
declare const __SB_REST_FILES__: string | undefined;

/** The addresses are relative to the file that holds this code, so they work from /snugboard_static/ and from the demo. */
export function preloadRestFiles(
  list: string | undefined = typeof __SB_REST_FILES__ === "undefined"
    ? undefined
    : __SB_REST_FILES__,
  base: string = import.meta.url,
): void {
  if (list === undefined || list === "") return;
  for (const name of list.split(",")) {
    // A name comes from our own build, never from the house. Importing only fetches and reads a
    // file; the real import afterwards finds it ready.
    void import(new URL(name, base).href).catch(() => undefined);
  }
}
