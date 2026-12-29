// The size of what a page fetches before it can draw, from the esbuild metafile: the entry and
// every file that it imports directly, but not what it fetches on demand. The speed test says how
// long that takes; this says it earlier and without the noise of a shared machine.

// Placeholders, Wouter decides: the sizes of 2026-12-29 plus about 5 %. Raise a limit only on purpose, in
// the pull request that needs it, with the reason.
export const LIMITS = {
  /** The panel that Home Assistant loads, one minified file (35.0 kB that day). */
  panelBytes: 36_700,
  /** Our own code in the first load of the demo page, without Lit, the invented houses and the demo (53.0 kB). */
  productBytes: 57_000,
};

/** Files that only the cards need: words, icons and the cards themselves. Never in the first load. */
export const ON_DEMAND = [
  /^frontend\/src\/icons\/paths\.ts$/,
  /^frontend\/src\/i18n\/(?:index|en|nl|en-cards|nl-cards)\.ts$/,
  /^frontend\/src\/cards\/(?:items|history)\//,
  /^frontend\/src\/cards\/base\/(?:item-card|slider|deliberate-dialog)\.ts$/,
];

/**
 * @param {{ outputs: Record<string, { bytes: number, imports: { path: string, kind: string }[], inputs: Record<string, { bytesInOutput: number }> }> }} meta
 * @param {string} entryName the file name of the entry, for example "demo.js"
 */
export function firstLoad(meta, entryName) {
  const entry = Object.keys(meta.outputs).find((path) => path.split("/").pop() === entryName);
  if (entry === undefined) throw new Error(`first load: no output is called ${entryName}`);
  const files = [];
  const todo = [entry];
  while (todo.length > 0) {
    const path = todo.pop();
    if (files.includes(path)) continue;
    files.push(path);
    for (const i of meta.outputs[path].imports)
      if (i.kind === "import-statement") todo.push(i.path);
  }
  const share = { product: 0, demo: 0, libraries: 0 };
  const sources = [];
  let total = 0;
  for (const path of files) {
    total += meta.outputs[path].bytes;
    for (const [source, { bytesInOutput }] of Object.entries(meta.outputs[path].inputs)) {
      if (bytesInOutput === 0) continue;
      sources.push(source);
      if (source.startsWith("frontend/src/")) share.product += bytesInOutput;
      else if (source.includes("node_modules/")) share.libraries += bytesInOutput;
      else share.demo += bytesInOutput;
    }
  }
  return { files: files.length, total, ...share, sources };
}

/** Problems as texts; an empty list means the sizes are fine. */
export function sizeProblems(panelBytes, load) {
  const problems = [];
  const say = (what, size, limit) => {
    if (size > limit) problems.push(`${what} is ${size} bytes, the limit is ${limit}`);
  };
  say("the panel", panelBytes, LIMITS.panelBytes);
  say("our own code in the first load", load.product, LIMITS.productBytes);
  // A reading of nothing is a broken check, not a small page.
  if (panelBytes === 0 || load.product === 0) problems.push("a size is zero, nothing was measured");
  for (const source of load.sources) {
    if (ON_DEMAND.some((pattern) => pattern.test(source))) {
      problems.push(`${source} is in the first load, but only the cards need it`);
    }
  }
  return problems;
}
