// Builds the room tile (vanilla, Lit, Preact) once per browser floor with esbuild.
// Sources are read from ../0.1.5/src (not modified). Output: dist/<lib>.<floor>.js
// plus results/sizes.json. Run: node scripts/build-floors.mjs
import { mkdirSync, rmSync, writeFileSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { gzipSync, brotliCompressSync, constants as zc } from 'node:zlib';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = resolve(ROOT, '..', '0.1.5', 'src');
const require = createRequire(join(ROOT, 'package.json'));
const esbuild = require('esbuild');

// Floors. `target` is passed to esbuild unchanged. Browser names are esbuild's own.
export const FLOORS = [
  { id: 'a-ha-legacy', label: 'HA legacy floor (browserslist [legacy])', target: 'chrome67,edge79,firefox98,ios15.4,safari15.4' },
  { id: 'b-ha-latest', label: 'HA latest-build gate (UA regex in index.html, approximated)', target: 'chrome132,edge132,firefox134,ios18.3,safari18.3' },
  { id: 'c-chrome90-safari14', label: 'Chrome 90 / Safari 14', target: 'chrome90,safari14' },
  { id: 'c2-chrome90-safari14.1', label: 'Chrome 90 / Safari 14.1 (substitute: esbuild cannot lower destructuring for safari14)', target: 'chrome90,safari14.1' },
  { id: 'd-chrome109-safari16.4', label: 'Chrome 109 / Safari 16.4', target: 'chrome109,safari16.4' },
  { id: 'e-chrome120-safari17', label: 'Chrome 120 / Safari 17', target: 'chrome120,safari17' },
  { id: 'f-esnext', label: 'esnext (no lowering)', target: 'esnext' },
];

export const TILES = [
  { id: 'vanilla', file: 'tiles/vanilla.js', tag: 'room-tile-vanilla' },
  { id: 'lit', file: 'tiles/lit.js', tag: 'room-tile-lit' },
  { id: 'preact', file: 'tiles/preact.js', tag: 'room-tile-preact' },
];

const GEN = join(ROOT, 'gen');
const DIST = join(ROOT, 'dist');
const RESULTS = join(ROOT, 'results');
rmSync(GEN, { recursive: true, force: true });
rmSync(DIST, { recursive: true, force: true });
mkdirSync(GEN, { recursive: true });
mkdirSync(DIST, { recursive: true });
mkdirSync(RESULTS, { recursive: true });

// Same entry shape as proof/0.1.5/scripts/build.mjs: tile plus mdi icons on globalThis.
function entrySource(tile) {
  return `import '${join(SRC, tile.file)}';\nimport { ICONS } from '${join(SRC, 'icons', 'mdi.js')}';\nglobalThis.__ICONS = ICONS;\n`;
}

function sizes(buf) {
  return {
    raw: buf.length,
    gzip9: gzipSync(buf, { level: 9 }).length,
    brotli11: brotliCompressSync(buf, {
      params: { [zc.BROTLI_PARAM_QUALITY]: 11, [zc.BROTLI_PARAM_SIZE_HINT]: buf.length },
    }).length,
  };
}

const results = [];
for (const floor of FLOORS) {
  for (const tile of TILES) {
    const entry = join(GEN, `${tile.id}.${floor.id}.js`);
    writeFileSync(entry, entrySource(tile));
    const out = join(DIST, `${tile.id}.${floor.id}.js`);
    const row = { lib: tile.id, floor: floor.id, label: floor.label, target: floor.target };
    try {
      const r = await esbuild.build({
        entryPoints: [entry], bundle: true, format: 'esm', platform: 'browser',
        target: floor.target.split(','), minify: true, sourcemap: false, legalComments: 'none',
        nodePaths: [join(ROOT, 'node_modules')], outfile: out, metafile: true, write: true,
        logLevel: 'silent',
      });
      const buf = readFileSync(out);
      row.ok = true;
      row.warnings = r.warnings.map((w) => w.text);
      row.bytes = sizes(buf);
      row.modules = Object.keys(r.metafile.inputs).length;
    } catch (err) {
      row.ok = false;
      row.error = String(err.message ?? err).split('\n').slice(0, 12).join('\n');
    }
    results.push(row);
    console.log(`${row.ok ? 'ok  ' : 'FAIL'} ${tile.id.padEnd(8)} ${floor.id.padEnd(24)} ${row.ok ? JSON.stringify(row.bytes) : row.error.split('\n')[0]}`);
  }
}

writeFileSync(join(RESULTS, 'sizes.json'), JSON.stringify({
  esbuild: require('esbuild/package.json').version,
  node: process.version,
  generated: new Date().toISOString(),
  floors: FLOORS,
  rows: results,
}, null, 2));
console.log('wrote', join(RESULTS, 'sizes.json'));
