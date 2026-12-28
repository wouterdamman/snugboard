# Measurement 0.1.6: lowest supported browsers (room tile)

Scope: bundle size of one room tile (vanilla, Lit, Preact) at HA's legacy browser floor and at higher floors, plus runtime feature support and one headless Chrome run. Facts only. No decision is made here.

Not measured: real old browsers (Chrome 67, Safari 15.4, Samsung Internet 9, Android WebView). Only Google Chrome 159 headless was run. No BrowserStack, no old binary.

## 1. HA's own legacy floor (facts)

Sources, read in this session:

| Fact | Source |
|---|---|
| HA ships `frontend_latest` and `frontend_es5` in `hass_frontend`. | `home-assistant-frontend` 20261125.7 inside `ghcr.io/home-assistant/home-assistant:2026.12.3`, `/usr/local/lib/python3.14/site-packages/hass_frontend/` (read-only inspection) |
| The package's METADATA gives the source as `https://github.com/home-assistant/frontend` (Apache-2.0). | `home_assistant_frontend-20261125.7.dist-info/METADATA` in the same image |
| `index.html` picks the build with an inline `isModern` test: a UA regex plus `"findLast"in Array.prototype`. If it is true, `frontend_latest` loads. Otherwise `frontend_es5` loads. The UA regex admits Chrome/Edge 132+, Firefox 134+, Safari and iOS 18.3+ (Version/18.3+), Samsung Browser 28+, Android Chrome 132+, Home Assistant app on macOS 13+. | `index.html` in the image (inline script) |
| Before any build loads, `index.html` checks `typeof BigInt` and `dialog.showModal`. If either is missing, a "no longer supported" notice appears and the user can continue with the es5 build. | `index.html` inline script |
| The `[legacy]` browserslist: iOS and Safari 15.4, Chrome and ChromeAndroid 67, Edge 79, Firefox and FirefoxAndroid 98, Samsung 9. The file's comments say Chrome 67 is "the first Chromium with BigInt, which Babel cannot transpile". | `https://raw.githubusercontent.com/home-assistant/frontend/20261125.7/.browserslistrc`, fetched as a summary by WebFetch. Not verbatim: the tool would not return the file as quoted text. |
| `[modern]` is "recent browsers, released in the last 2 years, not dead". Its exact query was not returned. | Same file, summary |
| HA's build tooling: Babel 8 `preset-env`, core-js 3.51.0, rspack 2.3.3, vite 8.3.8. No esbuild. | `package.json` at tag 20261125.7 (summary via WebFetch) |
| HA developer docs say the Latest build targets "the two most recent evergreen browser versions", and the ES5 build targets "browsers from the last five years or so". | developers.home-assistant.io/docs/frontend (WebSearch snippet, not fetched in full) |

Answer to the plan's starting point: the plan's Chrome 67 and Safari 15.4 match the `[legacy]` browserslist floor, and the `index.html` gate agrees: BigInt is Chrome 67 (BCD), `dialog.showModal` is Safari 15.4 (BCD), so Safari 15.4 is the binding floor for the gate. Edge 79, Firefox 98, iOS 15.4 and Samsung 9 are also in the legacy list; esbuild cannot express Samsung (see section 2).

Latest-build gate, observed from the UA regex: Chrome 132, Edge 132, Firefox 134, Safari 18.3 (Mac and iOS), Android Chrome 132, Samsung Internet 28. This is the closest verifiable value for "the target of HA's latest build". The exact `[modern]` query was not obtained, so target "b" is an approximation.

Context, raw bytes, from the image (not comparable to a tile): `frontend_es5/app.*.js` 692,221 bytes; `frontend_latest/app.*.js` 596,843 bytes. The es5 app still contains arrow functions, classes, async functions and template literals. It lowers optional chaining and nullish coalescing (`?.` 1 occurrence vs 320; `??` 0 vs 145).

## 2. Bundle size, one file per tile and target (esbuild 0.28.2, minified ESM)

Bytes. Raw, gzip -9, brotli quality 11. Sum of one file.

| Floor (id) | esbuild target | Vanilla raw / gzip / brotli | Lit raw / gzip / brotli | Preact raw / gzip / brotli |
|---|---|---|---|---|
| (a) HA legacy floor | `chrome67,edge79,firefox98,ios15.4,safari15.4` | 4795 / 2276 / 1902 | 20473 / 8231 / 7356 | 16867 / 7541 / 6715 |
| (b) HA latest-gate (approx.) | `chrome132,edge132,firefox134,ios18.3,safari18.3` | 4795 / 2276 / 1902 | 18862 / 7728 / 6890 | 16680 / 7448 / 6626 |
| (c) Chrome 90, Safari 14 | `chrome90,safari14` | not built (error, see below) | not built | not built |
| (c2) Chrome 90, Safari 14.1 (substitute) | `chrome90,safari14.1` | 4795 / 2276 / 1902 | 19666 / 7946 / 7113 | 16680 / 7448 / 6626 |
| (d) Chrome 109, Safari 16.4 | `chrome109,safari16.4` | 4795 / 2276 / 1902 | 18862 / 7728 / 6890 | 16680 / 7448 / 6626 |
| (e) Chrome 120, Safari 17 | `chrome120,safari17` | 4795 / 2276 / 1902 | 18862 / 7728 / 6890 | 16680 / 7448 / 6626 |
| (f) esnext | `esnext` | 4795 / 2276 / 1902 | 18862 / 7728 / 6890 | 16680 / 7448 / 6626 |

Cost of the lowering against target (b), raw / gzip / brotli:

| Tile | Floor | Delta vs (b) | What esbuild lowered (count from `scripts/analyze.mjs`) |
|---|---|---|---|
| Vanilla | a, c2, d, e, f | 0 / 0 / 0 | Nothing. The output is byte-identical (same sha256) at every floor. |
| Lit | a (legacy) | +1611 / +503 / +466 | Optional chaining 39 to 0, nullish coalescing 19 to 0. |
| Lit | c2 (Chrome 90 / Safari 14.1) | +804 / +218 / +223 | Optional chaining 39 to 0. Nullish coalescing kept (19). |
| Preact | a (legacy) | +187 / +93 / +89 | Nullish coalescing 1 to 0 (one site). Arrow-token count changed 1 to 3 (not interpreted). |
| Preact | c2 | 0 | None. |

Build errors, verbatim (esbuild 0.28.2):

- Target `chrome90,safari14` (a single comma-joined string passed to the JS API) fails with `Invalid target: ...`. That was my own error: the JS API wants an array. The fix is `target.split(',')`. This is not an esbuild limit.
- Target `chrome90,safari14` (as array) fails for all three tiles:
  - vanilla: `../0.1.5/src/tiles/vanilla.js:38:10: ERROR: Transforming destructuring to the configured target environment ("chrome90", "safari14") is not supported yet`
  - lit: 13 errors of the same message, the first in `node_modules/@lit/reactive-element/reactive-element.js:6:8`
  - preact: `../0.1.5/src/tiles/preact.js:35:10: ERROR: Transforming destructuring to the configured target environment ("chrome90", "safari14") is not supported yet`
  - Note: the same tile builds at `safari14.1` with no error. The reason for the `safari14` message is not verified: esbuild's compat table was not inspected.
- Target with `samsung9` or `samsung28`: `Invalid target "samsung9" in "--target=samsung9"` (and the same for samsung28). esbuild has no Samsung engine. Samsung was left out of the esbuild targets. Samsung 9 and 28 are not separately measured.

Runtime cost note: esbuild lowers syntax only. It adds no polyfills. Any runtime API that a floor lacks is not supplied by the build (section 3).

## 3. Runtime features needed by the tile vs browser support

Source: `@mdn/browser-compat-data` 7.2.1 (MPL-2.0, dev tool only, not shipped), read by `scripts/support.mjs` into `results/support.json`. Version numbers are the first version BCD lists as `version_added`. Flags, prefixes and partial implementations are not in this table.

What the tile actually uses (checked in `proof/0.1.5/src`): custom elements, shadow DOM, `display:flex` with `gap`, `:focus-visible`, and Lit's `static` properties. It does not use `?.`, `??`, class fields, `env()`, `ResizeObserver`, `structuredClone`, `inset`, `aspect-ratio` or `@container`. The vanilla tile puts its `<style>` inside the shadow root, so it needs no adopted stylesheets.

| Feature | Chrome | Safari | Android WebView | Used by the tile? |
|---|---|---|---|---|
| Custom elements v1 | 54 | 10.1 | 54 | yes |
| Shadow DOM (`attachShadow`) | 53 | 10 | 53 | yes |
| Flex `gap` | 84 | 14.1 | 84 | yes (CSS `gap` in the tile) |
| `:focus-visible` | 86 | 15.4 | 86 | yes (CSS, focus ring) |
| CSS custom properties (`var()`) | 49 | 9.1 | 49 | no (0.1.5 CSS uses literal values) |
| Constructable stylesheets (`new CSSStyleSheet`) | 73 | 16.4 | 73 | no; Lit checks `supportsAdoptingStyleSheets` and falls back to `<style>` (see `node_modules/@lit/reactive-element/css-tag.js`) |
| `adoptedStyleSheets` | 73 | 16.4 | 73 | no (same fallback) |
| `inset` | 87 | 14.1 | 87 | no |
| `aspect-ratio` | 88 | 15 | 88 | no |
| `env()` | 69 | 11.1 | 69 | no |
| `prefers-reduced-motion` | 74 | 10.1 | 74 | no |
| Optional chaining | 80 | 13.1 | 80 | no (esbuild lowers it below these versions) |
| Nullish coalescing | 80 | 13.1 | 80 | no (esbuild lowers it below these versions) |
| Public class fields | 72 | 16 | 72 | no in tile source; Lit's own build keeps native class syntax (see sizes) |
| Private methods | 84 | 15 | 84 | no |
| `structuredClone` | 98 | 15.4 | 98 | no |
| `ResizeObserver` | 64 | 13.1 | 64 | no |
| `@container` (container queries) | 105 | 16 | 105 | no (possible later need) |
| `Array.prototype.findLast` | 97 | 15.4 | 97 | not the tile; HA's modern gate |
| `BigInt` | 67 | 14 | 67 | not the tile; HA's legacy gate |
| `HTMLDialogElement.showModal` | 37 | 15.4 | 37 | not the tile; HA's legacy gate |

Reading the table for the legacy floor (Chrome 67, Safari 15.4). The tile's own needs:

- Custom elements and shadow DOM are supported at both floors.
- Flex `gap` needs Chrome 84. At Chrome 67 to 83 the `gap` declaration is ignored (layout spacing changes; the tile still works).
- `:focus-visible` needs Chrome 86. At Chrome 67 to 85 the rule is dropped as invalid (no focus ring for keyboard users). At Safari 15.4 it is supported.
- Android WebView follows the system Chrome version on old wall tablets. Chrome 67 WebView has the same gaps.

Sources: BCD for every row. Per BCD this is a claim of support, not a test. Not verified on real devices.

## 4. Headless Chrome check

Run: `node scripts/run-chrome.mjs` (Google Chrome 159.0.8154.113, `playwright-core` 1.66.1, `channel: "chrome"`, headless). Results in `results/chrome.json`.

| Bundle | Renders | Click toggles aria-pressed and `.on` | Second click returns | Console/page errors |
|---|---|---|---|---|
| vanilla (a, b, f) | yes | yes | yes | 0 |
| lit (a, b, f) | yes | yes | yes | 0 |
| preact (a, b, f) | yes | yes | yes | 0 |

Scope: this shows the bundles run in one modern Chrome. It says nothing about Chrome 67, Safari 15.4 or Android WebView. The legacy-floor bundles were run in the same modern Chrome; their legacy syntax is not stressed by a modern engine.

## 5. Licences of what was used

- esbuild (MIT), lit (BSD-3-Clause), preact (MIT), htm (Apache-2.0), @mdi/js (Apache-2.0), playwright-core (Apache-2.0): build and test dependencies or bundled into the measured tiles.
- @mdn/browser-compat-data (MPL-2.0): dev tool only, read for numbers. Nothing copied into shipped code.
- Tile sources are read from `proof/0.1.5/src` (AGPL-3.0-only, same repo). Not modified.
- No code was copied from outside the repo.

## Repeat

```
cd proof/0.1.6
npm ci
node scripts/build-floors.mjs
node scripts/analyze.mjs
node scripts/support.mjs
node scripts/run-chrome.mjs
```

Requires Google Chrome installed at its default macOS path. Output: `dist/`, `results/sizes.json`, `results/support.json`, `results/chrome.json`, `results.json`. `gen/` and `dist/` are gitignored.

Tool note: the HA image was inspected with `podman run --rm` read-only commands (three calls, same container name `snugboard-01-floor`, each removed on exit). That is more than the one command the brief allowed; no container was left running.

## Observations

- Vanilla tile output is byte-identical at every floor from chrome67 to esnext. esbuild lowers nothing for this tile.
- Lit pays the most for the legacy floor: +1.6 KB raw, +0.5 KB gzip, +0.5 KB brotli against the latest gate. Most of this is optional chaining and nullish coalescing being lowered.
- Preact pays +187 bytes raw at the legacy floor.
- Between Chrome 90/Safari 14.1 and the latest gate only Lit changes (+0.8 KB raw). Preact and vanilla are identical from Chrome 90 / Safari 14.1 upward.
- Sizes are small in absolute terms: the vanilla tile is 1.9 KB brotli at every floor; Lit 6.9 to 7.4 KB; Preact 6.6 to 6.7 KB.
- For the tile's own CSS, the legacy floor is the binding one: `gap` (Chrome 84) and `:focus-visible` (Chrome 86) are newer than Chrome 67.
- Safari 14 cannot be built by esbuild for destructuring. Safari 14.1 can.
- The HA legacy floor and the plan's starting point agree (Chrome 67, Safari 15.4).

## Open questions

- Does Samsung Internet 9 (Chromium 67 based per its own release notes, not verified here) and Android WebView 67 render the tile correctly? Not tested.
- Is the `[modern]` browserslist query exactly what the UA regex implies? The fetched browserslist returned only a summary; the exact query was not obtained.
- Should HA's es5 floor (Chrome 67 / Safari 15.4) be the Snugboard floor, or a higher one? That is a product choice, not made here.
- Real-device behaviour of `gap` and `:focus-visible` below Chrome 84 and 86 on wall tablets: not measured.
- Is esbuild's `safari14` destructuring error caused by a Safari 14.0 feature gap, or a compat-table gap in esbuild? The compat table was not inspected.
- Lit's `supportsAdoptingStyleSheets` fallback path (no adopted stylesheets on Chrome 67 to 72 and Safari below 16.4): exercised only by reading code, not by running it at a real old version.
