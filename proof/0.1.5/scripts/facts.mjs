// Facts per library, bundler and tool: pinned version, license (package.json and LICENSE file),
// publish date, weekly downloads, dependency counts, install size, and the licenses of every
// package that ends up in a bundle. Each item is installed alone in a scratch folder.
// Run: node scripts/facts.mjs   (writes the "facts" key of results.json)
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SCRATCH = process.env.FACTS_SCRATCH ?? join(tmpdir(), 'snugboard-proof-0.1.5-facts');
const pinned = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const pin = (name) => pinned.dependencies?.[name] ?? pinned.devDependencies?.[name];

// [name, role, version]. Versions come from package.json; tools not in package.json are pinned here.
const ITEMS = [
  ['lit', 'library', pin('lit')],
  ['preact', 'library', pin('preact')],
  ['htm', 'library helper (Preact + htm)', pin('htm')],
  ['svelte', 'library (compiled, customElement)', pin('svelte')],
  ['@mdi/js', 'icons option (i)', pin('@mdi/js')],
  ['@mdi/font', 'icons option (iii), size only', '7.4.47'],
  ['esbuild', 'bundler', pin('esbuild')],
  ['vite', 'bundler (uses rolldown internally)', pin('vite')],
  ['rollup', 'bundler', pin('rollup')],
  ['@rollup/plugin-node-resolve', 'rollup helper', pin('@rollup/plugin-node-resolve')],
  ['@rollup/plugin-terser', 'rollup helper (minify)', pin('@rollup/plugin-terser')],
  ['rolldown', 'bundler (stable 1.x)', pin('rolldown')],
  ['typescript', 'tsc floor (native tsc 7)', pin('typescript')],
  ['vitest', 'test tool (unit)', pin('vitest')],
  ['playwright-core', 'test tool (browser)', pin('playwright-core')],
  ['@web/test-runner', 'test tool (browser, size and one check only)', '1.0.1'],
];

const sh = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 28 }).toString();
const safe = (n) => n.replace(/[@/]/g, '_');

function licenseFile(dir) {
  for (const f of readdirSync(dir)) {
    if (/^(LICENSE|LICENCE|COPYING)/i.test(f)) {
      const head = readFileSync(join(dir, f), 'utf8').slice(0, 400).replace(/\s+/g, ' ');
      const kind = [
        ['AGPL', /GNU AFFERO/i], ['GPL', /GNU (LESSER )?GENERAL PUBLIC/i], ['Apache-2.0', /Apache License/i],
        ['MIT', /MIT License|Permission is hereby granted, free of charge/i], ['BSD', /BSD|Redistribution and use/i],
        ['ISC', /ISC License|Permission to use, copy, modify, and\/or distribute/i],
        ['0BSD', /Zero-Clause/i], ['MPL-2.0', /Mozilla Public License/i],
      ].find(([, re]) => re.test(head));
      return { file: f, detected: kind ? kind[0] : 'unrecognised: see file' };
    }
  }
  return null;
}

const npmView = (spec, field) => {
  try { return JSON.parse(sh('npm', ['view', spec, field, '--json'], ROOT)); } catch { return null; }
};

async function weekly(name) {
  try {
    const r = await fetch(`https://api.npmjs.org/downloads/point/last-week/${encodeURIComponent(name)}`);
    const j = await r.json();
    return j.downloads ?? null;
  } catch { return null; }
}

mkdirSync(SCRATCH, { recursive: true });
const facts = [];
for (const [name, role, version] of ITEMS) {
  const dir = join(SCRATCH, safe(name));
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: `scratch-${safe(name)}`, private: true }));
  sh('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund', '--save-exact', `${name}@${version}`], dir);
  const pkgDir = join(dir, 'node_modules', name);
  const pkg = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8'));
  const tree = JSON.parse(sh('npm', ['ls', '--all', '--json', '--omit=dev'], dir).replace(/^\s+/, '') || '{}');
  const all = JSON.parse(sh('npm', ['ls', '--all', '--json'], dir) || '{}');
  const names = (node, acc = new Set()) => {
    for (const [n, child] of Object.entries(node.dependencies ?? {})) { acc.add(n); names(child, acc); }
    return acc;
  };
  const runtime = names(tree); runtime.delete(name);
  const direct = Object.keys(pkg.dependencies ?? {});
  const everything = names(all); everything.delete(name);
  const du = sh('du', ['-sk', join(dir, 'node_modules')], dir).split('\t')[0];
  const time = npmView(`${name}@${version}`, 'time');
  const modified = npmView(name, 'time.modified');
  facts.push({
    name, role, version,
    license: pkg.license ?? null,
    licenseFile: licenseFile(pkgDir),
    publishedAt: time?.[version] ?? null,
    modifiedAt: typeof modified === 'string' ? modified : null,
    weeklyDownloads: await weekly(name),
    directRuntimeDeps: direct.length,
    transitiveRuntimeDeps: runtime.size - direct.filter((d) => runtime.has(d)).length,
    runtimeTreePackages: runtime.size,
    allTreePackagesIncludingDev: everything.size,
    installSizeKB: Number(du),
  });
  console.log(`${name}@${version}: license ${pkg.license}, runtime tree ${runtime.size}, all ${everything.size}, ${du} KB`);
}

// Licenses of every package that ends up in a bundle (esbuild metafile of each library candidate).
function bundleLicenses(metaPath) {
  const meta = JSON.parse(readFileSync(metaPath, 'utf8'));
  const found = new Map();
  for (const input of Object.keys(meta.inputs)) {
    const idx = input.lastIndexOf('node_modules/');
    if (idx < 0) continue;
    const rest = input.slice(idx + 'node_modules/'.length).split('/');
    const pkgName = rest[0].startsWith('@') ? `${rest[0]}/${rest[1]}` : rest[0];
    if (found.has(pkgName)) continue;
    const pj = resolve(ROOT, input.slice(0, idx), 'node_modules', pkgName, 'package.json');
    const p = existsSync(pj) ? JSON.parse(readFileSync(pj, 'utf8')) : {};
    found.set(pkgName, p.license ?? 'unknown');
  }
  return Object.fromEntries([...found].sort());
}
const BUNDLE_META = ['lit-esbuild', 'preact-esbuild', 'svelte-esbuild', 'vanilla-esbuild'];
const AGPL_OK = /^(MIT|ISC|BSD-|Apache-2\.0|0BSD|Unlicense|CC0|MPL-2\.0)/;
const bundles = Object.fromEntries(BUNDLE_META.map((id) => {
  const map = bundleLicenses(join(ROOT, 'dist', `${id}.meta.json`));
  const flagged = Object.entries(map).filter(([, l]) => !AGPL_OK.test(String(l)));
  return [id, { packages: map, needsReview: flagged }];
}));

// Web Test Runner: can it run one tile test? Checked in the scratch folder, not in the repo.
const wtr = join(SCRATCH, 'wtr-check');
mkdirSync(join(wtr, 'test'), { recursive: true });
copyFileSync(join(ROOT, 'dist', 'vanilla-esbuild.js'), join(wtr, 'tile.js'));
writeFileSync(join(wtr, 'test', 'tile.test.js'),
  `import '../tile.js';\n` +
  `describe('tile', () => { it('defines the element', () => {\n` +
  `  if (!customElements.get('room-tile-vanilla')) throw new Error('not defined');\n` +
  `}); });\n`);
let wtrCheck;
try {
  sh('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund', '--save-exact', '@web/test-runner@1.0.1'], wtr);
  const du = sh('du', ['-sk', join(wtr, 'node_modules')], wtr).split('\t')[0];
  let out = '';
  try {
    out = execFileSync(join(wtr, 'node_modules', '.bin', 'web-test-runner'), ['test/tile.test.js'], { cwd: wtr, stdio: ['ignore', 'pipe', 'pipe'], timeout: 120000 }).toString();
    wtrCheck = { ran: true, installKB: Number(du), output: out.slice(-400) };
  } catch (err) {
    wtrCheck = { ran: false, installKB: Number(du), error: String(err.stderr ?? err.stdout ?? err).slice(-600) };
  }
} catch (err) {
  wtrCheck = { ran: false, error: String(err).slice(-300) };
}

const factsOut = { items: facts, bundleLicenses: bundles, webTestRunnerCheck: wtrCheck };
const resultsPath = join(ROOT, 'results.json');
const prior = existsSync(resultsPath) ? JSON.parse(readFileSync(resultsPath, 'utf8')) : {};
writeFileSync(resultsPath, JSON.stringify({ ...prior, facts: factsOut }, null, 2) + '\n');
console.log('facts written to results.json');
