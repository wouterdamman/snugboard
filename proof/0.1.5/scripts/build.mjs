// Builds every candidate into dist/. Run: node scripts/build.mjs
import { mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative } from 'node:path';
import { createRequire } from 'node:module';
import { CANDIDATES, TAGS } from './candidates.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const GEN = join(ROOT, 'gen');
const DIST = join(ROOT, 'dist');
const require = createRequire(join(ROOT, 'package.json'));
const esbuild = require('esbuild');
const { readFile } = await import('node:fs/promises');
const { compile } = require('svelte/compiler');

rmSync(GEN, { recursive: true, force: true });
rmSync(DIST, { recursive: true, force: true });
mkdirSync(GEN, { recursive: true });
mkdirSync(DIST, { recursive: true });

// One entry per candidate: the tile plus its icon set, exposed on globalThis.
function entrySource(c) {
  const tile = c.lib === 'svelte' ? '../src/tiles/svelte/RoomTile.svelte' : `../src/tiles/${c.lib}.js`;
  const icons = c.icons === 'mdi' ? '../src/icons/mdi.js' : '../src/icons/handmade.js';
  return `import '${tile}';\nimport { ICONS } from '${icons}';\nglobalThis.__ICONS = ICONS;\n`;
}

const sveltePlugin = {
  name: 'svelte-custom-element',
  setup(build) {
    build.onLoad({ filter: /\.svelte$/ }, async (args) => {
      const source = await readFile(args.path, 'utf8');
      const { js } = compile(source, { customElement: true, filename: args.path, generate: 'client' });
      return { contents: js.code, loader: 'js', resolveDir: dirname(args.path) };
    });
  },
};

const results = [];

for (const c of CANDIDATES) {
  const entry = join(GEN, `${c.id}.js`);
  writeFileSync(entry, entrySource(c));
  const out = join(DIST, `${c.id}.js`);
  const tag = TAGS[c.lib];
  let files;

  if (c.bundler === 'esbuild') {
    await esbuild.build({
      entryPoints: [entry], bundle: true, format: 'esm', platform: 'browser', target: 'es2022',
      minify: true, sourcemap: false, legalComments: 'none', outfile: out,
      metafile: true, plugins: [sveltePlugin],
      write: true,
    }).then((r) => writeFileSync(join(DIST, `${c.id}.meta.json`), JSON.stringify(r.metafile)));
    files = [out];
  } else if (c.bundler === 'vite') {
    const { build } = require('vite');
    await build({
      configFile: false, logLevel: 'warn', root: ROOT,
      build: {
        lib: { entry, formats: ['es'], fileName: () => `${c.id}.js` },
        outDir: DIST, emptyOutDir: false, minify: true, sourcemap: false,
        target: 'es2022', reportCompressedSize: false,
      },
    });
    files = [out];
  } else if (c.bundler === 'rollup') {
    const { rollup } = require('rollup');
    const nodeResolve = require('@rollup/plugin-node-resolve').nodeResolve;
    const terser = require('@rollup/plugin-terser').default;
    const bundle = await rollup({ input: entry, plugins: [nodeResolve({ browser: true }), terser()] });
    await bundle.write({ file: out, format: 'es', sourcemap: false });
    await bundle.close();
    files = [out];
  } else if (c.bundler === 'rolldown') {
    const { rolldown } = require('rolldown');
    const bundle = await rolldown({ input: entry, platform: 'browser' });
    await bundle.write({ file: out, format: 'es', minify: true, sourcemap: false });
    await bundle.close();
    files = [out];
  } else if (c.bundler === 'tsc') {
    // tsc cannot bundle or minify: it emits one file per module, keeping relative imports.
    const tsc = join(ROOT, 'node_modules', '.bin', 'tsc');
    const srcFiles = [entry, join(ROOT, 'src/tiles/vanilla.js'), join(ROOT, 'src/tiles/style.css.js'),
      join(ROOT, 'src/format.js'), join(ROOT, 'src/icons/handmade.js')];
    execFileSync(tsc, ['--allowJs', '--target', 'ES2022', '--module', 'ES2022',
      '--moduleResolution', 'bundler', '--rootDir', ROOT, '--outDir', join(DIST, 'tsc'), ...srcFiles],
    { stdio: 'inherit' });
    // Minify each emitted file with esbuild.transform (tsc itself cannot minify).
    const emitted = join(DIST, 'tsc', 'gen', `${c.id}.js`);
    const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
      d.isDirectory() ? walk(join(dir, d.name)) : d.name.endsWith('.js') ? [join(dir, d.name)] : []);
    for (const f of walk(join(DIST, 'tsc'))) {
      const code = readFileSync(f, 'utf8');
      const min = await esbuild.transform(code, { minify: true, format: 'esm', target: 'es2022', legalComments: 'none' });
      writeFileSync(f, min.code);
    }
    files = [emitted];
    if (!existsSync(emitted)) throw new Error(`tsc did not emit ${emitted}`);
    results.push({ id: c.id, entry: relative(ROOT, emitted), tag, note: 'tsc output, each file minified by esbuild.transform' });
    continue;
  }
  results.push({ id: c.id, entry: relative(ROOT, out), tag });
  console.log(`built ${c.id}`);
}

writeFileSync(join(DIST, 'manifest.json'), JSON.stringify(results, null, 2));
console.log(`done: ${results.length} candidates in dist/`);
