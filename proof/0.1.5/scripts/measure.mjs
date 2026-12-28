// Sizes (raw, gzip -9, brotli q11) and start/update timings in headless Chrome.
// Run: node scripts/build.mjs && node scripts/measure.mjs   (add --smoke for one run each)
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { gzipSync, brotliCompressSync, constants as zc } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve, dirname as dn } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(join(ROOT, 'package.json'));
const { chromium } = require('playwright-core');
const SMOKE = process.argv.includes('--smoke');
const ROUNDS = SMOKE ? 1 : 20;
const THROTTLE = 4;
const manifest = JSON.parse(readFileSync(join(ROOT, 'dist', 'manifest.json'), 'utf8'));

// Closure of files reachable from an entry through relative imports (tsc output).
function closure(entryRel) {
  const seen = new Set();
  const visit = (abs) => {
    if (seen.has(abs)) return;
    seen.add(abs);
    const code = readFileSync(abs, 'utf8');
    const re = /(?:from\s*|import\s*)["'](\.{1,2}\/[^"']+)["']/g;
    let m;
    while ((m = re.exec(code))) visit(resolve(dn(abs), m[1]));
  };
  visit(join(ROOT, entryRel));
  return [...seen];
}

function sizes(files) {
  const raw = files.map((f) => readFileSync(f));
  const sum = (fn) => raw.reduce((a, b) => a + fn(b).length, 0);
  return {
    raw: sum((b) => b),
    gzip9: sum((b) => gzipSync(b, { level: 9 })),
    brotli11: sum((b) => brotliCompressSync(b, {
      params: { [zc.BROTLI_PARAM_QUALITY]: 11, [zc.BROTLI_PARAM_SIZE_HINT]: b.length },
    })),
    files: files.map((f) => f.slice(ROOT.length + 1)),
  };
}

const sizeResults = Object.fromEntries(manifest.map((c) => {
  const files = closure(c.entry);
  return [c.id, sizes(files)];
}));

// Test pages are generated per candidate, served from 127.0.0.1 only.
const html = (c) => `<!doctype html><html lang="en"><meta charset="utf-8">
<link rel="icon" href="data:,"><title>proof ${c.id}</title>
<body data-tag="${c.tag}"><div id="host"></div>
<script type="module" src="/${c.entry}"></script>
<script type="module" src="/harness/harness.js"></script>`;

const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  if (url.pathname.startsWith('/run/')) {
    const c = manifest.find((m) => m.id === url.pathname.slice(5));
    if (!c) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(html(c));
    return;
  }
  const rel = url.pathname.replace(/^\//, '');
  const file = join(ROOT, rel);
  if (!file.startsWith(ROOT) || !existsSync(file) || !/^(dist|harness)\//.test(rel)) {
    res.writeHead(404).end();
    return;
  }
  const type = file.endsWith('.js') ? 'text/javascript' : 'application/octet-stream';
  res.writeHead(200, { 'content-type': type }).end(readFileSync(file));
});

await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const chromeVersion = browser.version();

async function runOnce(c, throttled) {
  const context = await browser.newContext({ viewport: { width: 800, height: 600 }, serviceWorkers: 'block' });
  try {
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send('Performance.enable');
    if (throttled) await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE });
    const scriptMs = async () => {
      const { metrics } = await cdp.send('Performance.getMetrics');
      return metrics.find((m) => m.name === 'ScriptDuration').value * 1000;
    };
    const marks = {};
    await page.exposeFunction('__mark', async (label) => { marks[label] = await scriptMs(); return true; });
    await page.goto(`${base}/run/${c.id}`, { waitUntil: 'commit' });
    await page.waitForFunction(() => globalThis.__done === true, undefined, { timeout: 60000 });
    const result = await page.evaluate(() => globalThis.__result);
    result.scriptWindowMs = marks['window-end'] - marks['window-start'];
    return result;
  } finally {
    await context.close();
  }
}

const order = (round) => manifest.map((_, i) => manifest[(i + round) % manifest.length]);
const stats = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  const median = s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
  return { median: round2(median), min: round2(s[0]), max: round2(s[s.length - 1]), n: s.length };
};
const round2 = (x) => Math.round(x * 100) / 100;

const bench = { normal: {}, throttled: {} };
const failures = [];
for (const [mode, throttled] of [['normal', false], ['throttled', true]]) {
  // One unrecorded warm-up run per candidate.
  for (const c of manifest) await runOnce(c, throttled).catch(() => {});
  const samples = Object.fromEntries(manifest.map((c) => [c.id, []]));
  for (let round = 0; round < ROUNDS; round++) {
    for (const c of order(round)) {
      const r = await runOnce(c, throttled).catch((err) => ({ error: String(err) }));
      if (r.error) failures.push({ mode, id: c.id, round, error: r.error });
      else samples[c.id].push(r);
      process.stdout.write('.');
    }
  }
  process.stdout.write(`\n${mode} done\n`);
  for (const c of manifest) {
    const rs = samples[c.id];
    bench[mode][c.id] = {
      n: rs.length,
      fcpMs: stats(rs.map((r) => r.fcpMs)),
      rafMs: stats(rs.map((r) => r.rafMs)),
      updateScriptMs: stats(rs.map((r) => r.scriptWindowMs)),
      updateWallMs: stats(rs.map((r) => r.windowMs)),
      updateWorkMs: stats(rs.map((r) => r.updateWorkMs)),
      clickOk: rs.every((r) => r.pressedBefore === 'false' && r.pressedAfter === 'true' && r.classAfter && r.labelOk && r.iconOk),
      rerenderOk: rs.every((r) => r.rerenderOk),
      samples: rs.map((r) => ({
        fcp: round2(r.fcpMs), raf: round2(r.rafMs), script: round2(r.scriptWindowMs), work: round2(r.updateWorkMs), wall: round2(r.windowMs),
      })),
    };
  }
}

await browser.close();
server.close();

const out = {
  machine: { arch: execFileSync('uname', ['-m']).toString().trim(), os: execFileSync('sw_vers', ['-productVersion']).toString().trim(), chrome: chromeVersion, throttleRate: THROTTLE, rounds: ROUNDS },
  method: 'FCP (PerformanceObserver paint) from navigation start; update = CDP ScriptDuration delta over 20 ticks at 100 ms (2 s); one warm-up run per candidate; fresh context per run; order rotated per round',
  sizes: sizeResults,
  bench,
  failures,
};
if (SMOKE) {
  console.log(JSON.stringify({ failures, checks: Object.fromEntries(manifest.map((c) => [c.id, { click: bench.normal[c.id].clickOk, rerender: bench.normal[c.id].rerenderOk, fcp: bench.normal[c.id].samples[0], script: bench.normal[c.id].samples[0] }])) }, null, 1));
} else {
  const prior = existsSync(join(ROOT, 'results.json')) ? JSON.parse(readFileSync(join(ROOT, 'results.json'), 'utf8')) : {};
  writeFileSync(join(ROOT, 'results.json'), JSON.stringify({ ...prior, ...out }, null, 2) + '\n');
  console.log('wrote results.json');
}
