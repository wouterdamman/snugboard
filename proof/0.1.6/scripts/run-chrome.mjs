// Loads each dist bundle in the installed Google Chrome (playwright-core, channel "chrome",
// headless), sets the tile's properties, clicks it and checks that it renders and toggles.
// Writes results/chrome.json. This is one modern Chrome, NOT an old browser: it shows the
// bundles run, nothing about Chrome 67 or Safari 15.4.
// Run: node scripts/run-chrome.mjs   (after node scripts/build-floors.mjs)
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const RESULTS = join(ROOT, 'results');
mkdirSync(RESULTS, { recursive: true });
const require = createRequire(join(ROOT, 'package.json'));
const { chromium } = require('playwright-core');

const TAGS = { vanilla: 'room-tile-vanilla', lit: 'room-tile-lit', preact: 'room-tile-preact' };

// Serve dist/ and a test page per bundle from one local server, bound to 127.0.0.1.
const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  if (url.pathname.startsWith('/dist/')) {
    let body;
    try { body = readFileSync(join(ROOT, url.pathname)); } catch { body = null; }
    if (body === null) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': 'text/javascript' });
    res.end(body);
    return;
  }
  const file = url.pathname.slice(1).replace(/\.html$/, '');
  const [lib, floor] = [file.split('.')[0], file.split('.').slice(1).join('.')];
  res.writeHead(200, { 'content-type': 'text/html' });
  res.end(`<!doctype html><html><body><div id="host"></div>
<script type="module" src="/dist/${lib}.${floor}.js"></script>
<script type="module">
  window.__ready = customElements.whenDefined('${TAGS[lib]}').then(() => true);
</script></body></html>`);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

const bundles = readdirSync(DIST).filter((f) => f.endsWith('.js')).sort()
  .filter((f) => /\.(a-ha-legacy|b-ha-latest|f-esnext)\.js$/.test(f));

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const version = browser.version();
const out = [];
try {
  for (const f of bundles) {
    const [lib, ...rest] = f.replace(/\.js$/, '').split('.');
    const floor = rest.join('.');
    const page = await browser.newPage();
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
    const result = { file: `dist/${f}`, lib, floor, ok: false };
    try {
      await page.goto(`${base}/${f.replace(/\.js$/, '')}.html`, { waitUntil: 'load' });
      await page.waitForFunction((tag) => Boolean(customElements.get(tag)), TAGS[lib], { timeout: 15000 });
      const r = await page.evaluate(async (tag) => {
        const host = document.getElementById('host');
        const el = document.createElement(tag);
        el.name = 'Living room';
        el.icon = globalThis.__ICONS[0];
        el.on = false;
        el.temperature = 20.5;
        host.append(el);
        await new Promise((res) => requestAnimationFrame(() => res()));
        const btn = () => el.shadowRoot && el.shadowRoot.querySelector('button');
        const before = btn() && {
          pressed: btn().getAttribute('aria-pressed'),
          label: btn().getAttribute('aria-label'),
          text: el.shadowRoot.textContent.replace(/\s+/g, ' ').trim(),
        };
        btn().click();
        await new Promise((res) => requestAnimationFrame(() => res()));
        const after = { pressed: btn().getAttribute('aria-pressed'), cls: btn().classList.contains('on') };
        btn().click();
        await new Promise((res) => requestAnimationFrame(() => res()));
        const back = btn().getAttribute('aria-pressed');
        const rect = btn().getBoundingClientRect();
        return { before, after, back, width: rect.width, height: rect.height };
      }, TAGS[lib]);
      result.before = r.before;
      result.afterClick = r.after;
      result.afterSecondClick = r.back;
      result.buttonBox = { width: r.width, height: r.height };
      result.rendered = Boolean(r.before && r.before.label === 'Living room' && r.before.text.includes('Living room'));
      result.toggles = r.after.pressed === 'true' && r.after.cls === true && r.back === 'false';
      result.ok = result.rendered && result.toggles && errors.length === 0;
    } catch (err) {
      result.error = String(err.message ?? err).split('\n')[0];
    }
    result.errors = errors;
    out.push(result);
    console.log(`${result.ok ? 'PASS' : 'FAIL'} ${f} rendered=${result.rendered} toggles=${result.toggles} errors=${errors.length}`);
    await page.close();
  }
} finally {
  await browser.close();
  server.close();
}

writeFileSync(join(RESULTS, 'chrome.json'), JSON.stringify({
  browser: 'Google Chrome (installed, channel "chrome"), headless',
  version,
  note: 'One modern Chrome build. Not an old browser: says nothing about Chrome 67 or Safari 15.4.',
  generated: new Date().toISOString(),
  results: out,
}, null, 2) + '\n');
console.log(`wrote ${join(RESULTS, 'chrome.json')} with Chrome ${version}`);
