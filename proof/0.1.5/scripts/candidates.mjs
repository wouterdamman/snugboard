// The candidate matrix. Every id maps to one built file (or one tsc output tree).
export const TAGS = {
  vanilla: 'room-tile-vanilla',
  lit: 'room-tile-lit',
  preact: 'room-tile-preact',
  svelte: 'room-tile-svelte',
};

export const CANDIDATES = [
  // Library matrix, esbuild, @mdi/js icons
  { id: 'vanilla-esbuild', lib: 'vanilla', bundler: 'esbuild', icons: 'mdi' },
  { id: 'lit-esbuild', lib: 'lit', bundler: 'esbuild', icons: 'mdi' },
  { id: 'preact-esbuild', lib: 'preact', bundler: 'esbuild', icons: 'mdi' },
  { id: 'svelte-esbuild', lib: 'svelte', bundler: 'esbuild', icons: 'mdi' },
  // Bundler matrix, vanilla tile
  { id: 'vanilla-vite', lib: 'vanilla', bundler: 'vite', icons: 'mdi' },
  { id: 'vanilla-rollup', lib: 'vanilla', bundler: 'rollup', icons: 'mdi' },
  { id: 'vanilla-rolldown', lib: 'vanilla', bundler: 'rolldown', icons: 'mdi' },
  // Bundler matrix, Lit tile
  { id: 'lit-vite', lib: 'lit', bundler: 'vite', icons: 'mdi' },
  { id: 'lit-rollup', lib: 'lit', bundler: 'rollup', icons: 'mdi' },
  { id: 'lit-rolldown', lib: 'lit', bundler: 'rolldown', icons: 'mdi' },
  // Icon option (ii) hand-made paths, esbuild
  { id: 'vanilla-esbuild-handmade', lib: 'vanilla', bundler: 'esbuild', icons: 'handmade' },
  { id: 'lit-esbuild-handmade', lib: 'lit', bundler: 'esbuild', icons: 'handmade' },
  // Floor: tsc only (no bundling, no minify from tsc itself), vanilla tile
  { id: 'vanilla-tsc', lib: 'vanilla', bundler: 'tsc', icons: 'handmade' },
];
