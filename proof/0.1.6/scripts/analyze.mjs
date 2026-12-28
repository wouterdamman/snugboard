// Reads dist/*.js and results/sizes.json; writes results.json with sizes (raw, gzip -9,
// brotli q11), a sha256 per file, and approximate counts of syntax that esbuild lowers
// for older targets. Counts are regex-based on minified output: approximate, not a parser.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gzipSync, brotliCompressSync, constants as zc } from 'node:zlib';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const sizesDoc = JSON.parse(readFileSync(join(ROOT, 'results', 'sizes.json'), 'utf8'));

const FEATURES = {
  optionalChain: /\?\./g,
  nullish: /\?\?(?!=)/g,
  arrow: /=>/g,
  classKeyword: /\bclass\b/g,
  asyncKeyword: /\basync\b/g,
  exponent: /\*\*/g,
  privateName: /#[A-Za-z_]\w*\b(?!\s*\{)/g,
  staticBlock: /\bstatic\{/g,
  templateLiteral: /`/g,
};

const count = (src, re) => (src.match(re) || []).length;

const rows = [];
for (const file of readdirSync(DIST).filter((f) => f.endsWith('.js')).sort()) {
  const buf = readFileSync(join(DIST, file));
  const src = buf.toString('utf8');
  const [lib, floor] = [file.split('.')[0], file.split('.').slice(1, -1).join('.')];
  const meta = sizesDoc.rows.find((r) => r.lib === lib && r.floor === floor);
  rows.push({
    file: `dist/${file}`,
    lib,
    floor,
    sha256: createHash('sha256').update(buf).digest('hex'),
    bytes: {
      raw: buf.length,
      gzip9: gzipSync(buf, { level: 9 }).length,
      brotli11: brotliCompressSync(buf, {
        params: { [zc.BROTLI_PARAM_QUALITY]: 11, [zc.BROTLI_PARAM_SIZE_HINT]: buf.length },
      }).length,
    },
    features: Object.fromEntries(Object.entries(FEATURES).map(([k, re]) => [k, count(src, re)])),
    warnings: meta?.warnings ?? [],
  });
}

// Floors that esbuild could not build, verbatim error first line.
const failed = sizesDoc.rows.filter((r) => !r.ok).map((r) => ({
  lib: r.lib, floor: r.floor, target: r.target, error: r.error,
}));

const out = {
  measurement: '0.1.6 lowest supported browsers (bundle size only; no real old browsers tested)',
  esbuild: sizesDoc.esbuild,
  node: sizesDoc.node,
  floors: sizesDoc.floors,
  files: rows,
  failedBuilds: failed,
};
writeFileSync(join(ROOT, 'results.json'), JSON.stringify(out, null, 2) + '\n');
console.log(`wrote results.json: ${rows.length} files, ${failed.length} failed builds`);
