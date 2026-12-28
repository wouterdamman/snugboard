// Reads the first version each browser shipped a feature in, from the pinned
// @mdn/browser-compat-data package (MPL-2.0, dev tool only, not shipped). Writes results/support.json.
// Run: node scripts/support.mjs
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(join(ROOT, 'package.json'));
const bcd = require('@mdn/browser-compat-data');
const bcdVersion = JSON.parse(readFileSync(join(ROOT, 'node_modules', '@mdn', 'browser-compat-data', 'package.json'), 'utf8')).version;
mkdirSync(join(ROOT, 'results'), { recursive: true });

// Feature -> BCD path. Path is resolved by walking the "." separated keys.
const FEATURES = [
  ['custom elements v1', 'api.CustomElementRegistry'],
  ['shadow DOM (attachShadow)', 'api.Element.attachShadow'],
  ['constructable stylesheets (new CSSStyleSheet)', 'api.CSSStyleSheet.CSSStyleSheet'],
  ['adoptedStyleSheets', 'api.Document.adoptedStyleSheets'],
  ['CSS custom properties (var())', 'css.properties.custom-property'],
  ['focus-visible selector', 'css.selectors.focus-visible'],
  ['inset property', 'css.properties.inset'],
  ['aspect-ratio property', 'css.properties.aspect-ratio'],
  ['gap in flexbox', 'css.properties.gap.flex_context'],
  ['env() function', 'css.types.env'],
  ['prefers-reduced-motion media feature', 'css.at-rules.media.prefers-reduced-motion'],
  ['optional chaining', 'javascript.operators.optional_chaining'],
  ['nullish coalescing', 'javascript.operators.nullish_coalescing'],
  ['public class fields', 'javascript.classes.public_class_fields'],
  ['private methods', 'javascript.classes.private_class_methods'],
  ['structuredClone', 'api.structuredClone'],
  ['ResizeObserver', 'api.ResizeObserver'],
  ['container queries (@container)', 'css.at-rules.container'],
  ['Array.prototype.findLast (HA modern gate)', 'javascript.builtins.Array.findLast'],
  ['BigInt (HA legacy gate)', 'javascript.builtins.BigInt'],
  ['HTMLDialogElement.showModal (HA legacy gate)', 'api.HTMLDialogElement.showModal'],
];

const get = (path) => path.split('.').reduce((o, k) => (o ? o[k] : undefined), bcd);

const pick = (node, browser) => {
  const s = node?.__compat?.support?.[browser];
  const first = Array.isArray(s) ? s[0] : s;
  if (!first) return null;
  return {
    added: first.version_added,
    removed: first.version_removed ?? null,
    flags: Boolean(first.flags),
    prefix: Boolean(first.prefix),
    partial: Boolean(first.partial_implementation),
    notes: first.notes ? (Array.isArray(first.notes) ? first.notes.join(' ') : first.notes) : null,
  };
};

const rows = FEATURES.map(([label, path]) => {
  const node = get(path);
  if (!node) return { feature: label, path, missing: true };
  return {
    feature: label,
    path,
    chrome: pick(node, 'chrome'),
    safari: pick(node, 'safari'),
    chrome_android: pick(node, 'chrome_android'),
    webview_android: pick(node, 'webview_android'),
    safari_ios: pick(node, 'safari_ios'),
  };
});

writeFileSync(join(ROOT, 'results', 'support.json'), JSON.stringify({
  source: '@mdn/browser-compat-data (npm), pinned in package.json',
  bcdVersion,
  note: 'version_added as given by BCD. "true" means the BCD cannot give a number. flags/prefix/partial shown when set.',
  rows,
}, null, 2) + '\n');

for (const r of rows) {
  const f = (x) => (x ? `${x.added}${x.flags ? ' (flag)' : ''}${x.prefix ? ' (prefix)' : ''}${x.partial ? ' (partial)' : ''}` : '-');
  console.log(`${r.feature.padEnd(46)} chrome=${f(r.chrome)}  safari=${f(r.safari)}  webview=${f(r.webview_android)}${r.missing ? '  MISSING PATH' : ''}`);
}
