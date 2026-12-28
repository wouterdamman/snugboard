# Measurement 0.1.5: frontend library, bundler, icons and test tools

Facts and measurements only. No decision is made here; the product owner runs the vote.
Scope: one room tile (name, mdi icon path, on/off, temperature; click toggles; 10 Hz update for 2 s).
Raw data: `results.json` (sizes, bench samples, facts, bundle licenses, Web Test Runner check).
Code: `src/`, `harness/harness.js`, `scripts/`, `test/`.

## Machine and versions

- Machine: Apple Silicon (`uname -m` = arm64), macOS 27.3 (`sw_vers`), Node v26.15.1, pnpm 9.15.9.
- Chrome: 159.0.8154.113 (`/Applications/Google Chrome.app`, `channel: "chrome"`, headless).
- Laptop not power- or thermal-controlled; other apps were open. Single session.

## Repeat

```sh
cd proof/0.1.5
pnpm install --frozen-lockfile
pnpm run build            # node scripts/build.mjs  -> dist/ (gitignored)
pnpm run measure          # build + node scripts/measure.mjs (sizes + 20 runs x 2 modes, ~15 min) -> results.json
pnpm run facts            # node scripts/facts.mjs (npm installs per item in a scratch folder, ~3 min) -> results.json
pnpm run test:node        # node --test on the pure helper
pnpm run test:vitest      # Vitest on the same helper
```

## Sizes (bytes) and start time (ms)

Sizes: sum over the emitted files reachable from the entry. Gzip = zlib level 9, brotli = quality 11.
Start time = First Contentful Paint from navigation start (`PerformanceObserver` paint entries). The page holds only the tile, so FCP is the first paint of the tile. Headless FCP is quantised in steps of about 4 ms, so `rAF` (the `requestAnimationFrame` after insertion) is also given.
Update script = CDP `Performance.getMetrics` ScriptDuration delta over the 2 s window. Update work = in-page wall time of the 20 updates (set property until the next task, minus the same wait without a set).
Each cell: median of 20 runs, one unrecorded warm-up per candidate, fresh browser context per run, candidate order rotated per round. Min-max in brackets where given.
Throttle: `Emulation.setCPUThrottlingRate` rate 4.

| Candidate | Raw | gzip -9 | brotli q11 | FCP normal median (min-max) | FCP 4x median (min-max) | rAF normal / 4x | Update script normal / 4x (CDP) | Update work normal / 4x (in-page) | Click and re-render |
|---|---:|---:|---:|---|---|---|---|---|---|
| vanilla-esbuild | 4795 | 2276 | 1902 | 34 (20-40) | 62 (44-68) | 20.3 / 31.7 | 2.91 / 1.04 | 3.65 / 0.75 | yes |
| lit-esbuild | 18862 | 7728 | 6890 | 24 (20-44) | 64 (56-68) | 19.1 / 51.2 | 2.90 / 1.23 | 3.60 / 1.00 | yes |
| preact-esbuild | 16680 | 7448 | 6626 | 24 (20-44) | 60 (44-72) | 18.2 / 35.1 | 2.83 / 1.01 | 4.75 / 0.90 | yes |
| svelte-esbuild | 73449 | 28256 | 25139 | 28 (20-44) | 64 (60-68) | 18.6 / 42.5 | 2.76 / 1.14 | 6.40 / 2.00 | yes |
| vanilla-vite | 4947 | 2275 | 1934 | 24 (20-40) | 60 (48-68) | 17.3 / 31.8 | 2.93 / 1.29 | 3.65 / 0.70 | yes |
| vanilla-rollup | 4687 | 2214 | 1862 | 24 (20-40) | 62 (56-64) | 19.0 / 31.8 | 2.96 / 1.06 | 3.75 / 0.80 | yes |
| vanilla-rolldown | 4655 | 2199 | 1840 | 26 (16-40) | 60 (48-68) | 19.6 / 31.4 | 3.01 / 0.91 | 3.75 / 0.80 | yes |
| lit-vite | 23254 | 8285 | 7319 | 26 (20-44) | 64 (44-76) | 20.0 / 50.9 | 2.78 / 1.25 | 3.85 / 0.85 | yes |
| lit-rollup | 19176 | 7674 | 6794 | 24 (20-40) | 64 (56-104) | 17.6 / 51.1 | 2.92 / 1.40 | 3.90 / 1.10 | yes |
| lit-rolldown | 19189 | 7644 | 6779 | 24 (20-40) | 62 (56-76) | 19.2 / 51.1 | 2.75 / 1.12 | 3.45 / 0.80 | yes |
| vanilla-esbuild-handmade | 2509 | 1274 | 1050 | 24 (20-44) | 62 (52-68) | 18.2 / 31.9 | 2.79 / 0.93 | 3.70 / 0.65 | yes |
| lit-esbuild-handmade | 16552 | 6634 | 6004 | 24 (20-40) | 64 (60-76) | 19.8 / 50.9 | 2.75 / 0.97 | 4.05 / 1.00 | yes |
| vanilla-tsc (floor) | 2764 | 1572 | 1326 | 24 (20-40) | 60 (56-64) | 20.7 / 50.4 | 2.81 / 1.17 | 3.65 / 1.05 | yes |

Candidate notes:
- Library rows use `@mdi/js` icons and esbuild 0.28.2.
- Bundler rows use the vanilla tile (and the Lit tile for Vite, Rollup and Rolldown). esbuild is the fixed case for Lit.
- `vanilla-esbuild-handmade` and `lit-esbuild-handmade` use the 12 hand-made icons (option ii).
- `vanilla-tsc` is the floor. tsc cannot bundle or minify, so the tsc output of the tile, its helpers and the hand-made icons is emitted, and each file is then minified with `esbuild.transform`. Its size is the sum of those files.
- Each tile runs the same behaviour check in the browser: `aria-pressed` and the `on` class flip on click, the icon path is set, the label is set, and the temperature shows `22.8°` after the 2 s update. All 13 candidates passed in every run (0 failures).

Per-run samples are in `results.json` under `bench.normal` and `bench.throttled`.

### Caveats on the numbers

- The 4x-throttled update numbers are lower than the normal ones for every candidate (for example 0.75 ms against 3.65 ms for the vanilla tile). That is the opposite of what CPU throttling should do. A separate probe showed that throttling does slow in-page compute (about 3 to 4 times wall time), so the cause is not verified. Treat the update rows as low confidence. The throttled FCP and rAF rows do show the expected slow-down.
- The update-window ScriptDuration is in the same range (2 to 6 ms normal) and is only useful as a rough number.
- The FCP quantisation (about 4 ms steps in headless) means differences under about 8 ms are not meaningful.

## Libraries (facts)

| Item | Version (exact) | License (package.json / LICENSE) | Last publish of this version | Last modified | Weekly downloads (npm API) | Direct runtime deps | Transitive runtime deps | Install size (KB) |
|---|---|---|---|---|---:|---:|---:|---:|
| lit | 3.3.3 | BSD-3-Clause / BSD | 2026-05-14 | 2026-05-14 | 9,950,121 | 3 | 2 | 5,960 |
| preact | 11.3.0 | MIT / MIT | 2026-12-05 | 2026-12-05 | 62,216,277 | 0 | 0 (see note) | 884 |
| htm (Preact helper) | 3.1.1 | Apache-2.0 / Apache-2.0 | 2022-04-26 | 2022-10-11 | 2,425,158 | 0 | 0 | 228 |
| svelte (compiled, customElement) | 5.63.0 | MIT / MIT | 2026-12-20 | 2026-12-20 | 11,495,434 | 14 | 4 | 8,248 |
| solid-js | not built | | | | | | | |

Note: `preact` lists an unmet optional peer (`preact-render-to-string`) that the script counted as one transitive dependency. Its real runtime dependencies are 0.
Svelte is a compiler: only its runtime (`svelte/internal/*`, `esm-env`) ends up in the tile bundle.

## Icons

| Option | Package and version | License | Size |
|---|---|---|---|
| (i) @mdi/js, 12 icons, tree-shaken | `@mdi/js` 7.4.47 | Package says Apache-2.0. Its LICENSE file says: icons are Apache 2.0 "some of the icons", and "all other icons are either redistributed under their respective licenses or are distributed under the Apache 2.0 license" | 12 paths in the Lit bundle: about 2.3 KB raw more than option (ii) (18,862 vs 16,552 bytes) |
| (ii) 12 hand-made SVG path strings | authored for this measurement in `src/icons/handmade.js` | the file is project code, AGPL-3.0-only, no external source | 12 paths, see `sizes` in results.json |
| (iii) full icon font, `@mdi/font` 7.4.47 | `materialdesignicons.min.css` 346,626 bytes; `materialdesignicons-webfont.woff2` 403,216 bytes | Font: Apache 2.0 per the LICENSE file, same mixed "respective licenses" clause as (i) | CSS raw 346,626 / gzip 52,702 / brotli 42,396. WOFF2 raw 403,216 / gzip 395,304 / brotli 394,990. Roughly 400 KB for the font plus the CSS, for the whole icon set, not 12 icons. Not measured in a page |

Icon license point for the vote: the mdi collection is not uniformly Apache 2.0. Each of the 12 icons would need its source checked before (i) or (iii) is accepted. That check was not done here.

## Bundlers (facts)

| Item | Version | License | Published | Weekly downloads | Dependencies (npm ls, prod tree) | Install size (KB) |
|---|---|---|---|---:|---|---:|
| esbuild | 0.28.2 | MIT | 2026-08-08 | 462,482,993 | 26 packages | 10,512 |
| Vite | 8.4.6 | MIT | 2026-12-24 | 317,234,615 | 5 direct, 53 packages in tree. Uses Rolldown internally (`rolldown ~1.6.0`) | 36,624 |
| Rollup | 5.2.1 | MIT | 2026-12-22 | 167,764,986 | 26 packages (+ `@rollup/plugin-node-resolve` 16.1.0 and `@rollup/plugin-terser` 1.1.0 for the Lit and vanilla builds) | 5,600 (+1,300 and 4,968) |
| Rolldown | 1.6.0 (npm `latest` tag; stable 1.x line) | MIT | 2026-12-23 | 224,580,944 | 18 packages | 23,896 |
| tsc (TypeScript 7 native) | 7.1.2 | Apache-2.0 | 2026-12-17 | 480,911,911 | 21 packages | 34,976 |

Rolldown is available as a stable 1.x package (`latest` 1.6.0).

## Test tools (facts)

| Tool | Version | License | Packages in tree | Install size (KB) | Result |
|---|---|---|---:|---:|---|
| `node --test` (Node built-in) | Node v26.15.1 | n/a (built in) | 0 | 0 | 2 of 2 pass |
| Vitest | 5.1.2 | MIT | 84 (npm ls --all) | 41,788 | 2 of 2 pass |
| playwright-core (with installed Chrome, `channel: "chrome"`) | 1.66.1 | Apache-2.0 | 0 | 14,132 | runs the tile test (behaviour and re-render) in the measurement harness, all 13 candidates |
| Web Test Runner | 1.0.1 | MIT (package.json; no LICENSE file in the package) | 293 | 61,660 | one-line check ran the tile test in Chrome (`web-test-runner test/tile.test.js`) and passed |

The Web Test Runner check is in `facts.webTestRunnerCheck` in `results.json`. It used the built vanilla tile only. The npm `weekly downloads` for Web Test Runner were 183,061.

## License check (bundled packages)

Every package that ends up in a tile bundle (esbuild metafile, `results.json` under `facts.bundleLicenses`):

| Bundle | Packages in bundle | Licenses | Needs review |
|---|---|---|---|
| vanilla-esbuild | `@mdi/js` | Apache-2.0 | none |
| lit-esbuild | `lit`, `@lit/reactive-element`, `lit-element`, `lit-html`, `@mdi/js` | BSD-3-Clause, Apache-2.0 | none |
| preact-esbuild | `preact`, `htm`, `@mdi/js` | MIT, Apache-2.0, Apache-2.0 | none |
| svelte-esbuild | `svelte`, `esm-env`, `@mdi/js` | MIT, MIT, Apache-2.0 | none |

All of these are compatible with AGPL-3.0. The Svelte bundle contains `https://svelte.dev/e/...` error-message strings and SVG namespace strings. A grep found them as text only. Runtime network requests were not logged separately, so "no requests" is not verified.
The `@mdi/js` icon-license point above still applies.

## Failures and what was not done

- Builds: all 13 candidates built on the first try, no failed tool. Vite and rolldown were not rebuilt with alternative configs.
- Measurement: 0 failed runs out of 13 x 20 x 2 recorded runs.
- Solid (option e): not built. Not measured. Reason: time, as allowed by the task.
- Not checked: iOS Safari, Android, Firefox, older Chrome (the 0.1.6 browser floor is a separate task). Not checked on a real Home Assistant companion app or a wall tablet.
- Not checked: the Lit tile in dev mode, minify differences in other bundlers' options, and tree shaking of a bigger icon set.
- Not verified: the cause of the lower throttled update numbers (see caveats).
- Not measured: the icon font's effect in a page (only file sizes).
- Not checked per icon: the license of each of the 12 `@mdi/js` icons.
- Not checked: whether a Snugboard build would use `@mdi/js` or a different set.
- The hand-made icons (ii) are simple geometric paths, not a faithful copy of any icon. They are for measurement only.

## Observations (neutral)

- The smallest candidates are the vanilla tile with no library (about 4.7 KB raw in bundles, about 2.2 KB gzip). The hand-made icons variant without any library is the smallest overall (2.5 KB raw).
- Lit adds about 14.1 KB raw over vanilla in the esbuild build (lit-esbuild minus vanilla-esbuild, both with @mdi/js).
- Preact adds about 12 KB raw over vanilla in the esbuild build.
- Svelte's compiled output is about 73 KB raw for this one tile (about 25 KB brotli). The split between runtime and component code was not measured.
- Vite's lib build for the vanilla tile is 152 bytes larger than esbuild's. The Lit build is 4.4 KB larger with Vite than with esbuild.
- The hand-made icon set saves about 2.3 KB raw for Lit and about 2.3 KB for vanilla (4,795 vs 2,509).
- The icon font costs about 400 KB (woff2) plus about 347 KB of CSS, for the whole set, against about 2 to 3 KB for the 12 icons.
