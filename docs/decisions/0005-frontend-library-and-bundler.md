# 0005: Frontend library and bundler

- **Date:** 2026-12-28
- **Status:** accepted
- **Decided by:** a vote of three independent agents

## Question

Which library draws the panel and the cards, and which bundler builds them into `custom_components/snugboard/frontend/`? The choice is hard to undo once cards exist, and it sets the size and start time of every screen.

## Facts

One room tile (name, icon, on/off, temperature, click toggle, 10 Hz update for 2 s) was built with each candidate and measured. Source, scripts and raw data: branch `proof/0.1.5-tools`, folder `proof/0.1.5/`. Chrome 159 headless on Apple Silicon, 20 runs per cell, fresh context per run. Start time is first contentful paint; headless Chrome quantises it to about 4 ms, so differences under 8 ms mean nothing. Real tablets were not measured; the CPU-throttled column (4x) is the closest stand-in. The update-window numbers are low confidence (throttled values came out lower than normal values, cause unknown) and are left out here.

| Candidate (esbuild, `@mdi/js` icons) | Raw | gzip | brotli | FCP normal | FCP 4x |
|---|---:|---:|---:|---:|---:|
| Vanilla web component | 4,795 | 2,276 | 1,902 | 34 ms | 62 ms |
| Lit 3.3.3 | 18,862 | 7,728 | 6,890 | 24 ms | 64 ms |
| Preact 11.3.0 (with htm 3.1.1) | 16,680 | 7,448 | 6,626 | 24 ms | 60 ms |
| Svelte 5.63.0 (custom element) | 73,449 | 28,256 | 25,139 | 28 ms | 64 ms |
| Solid | not built | | | | |

| Bundler (vanilla tile / Lit tile, raw bytes) | Version | License | Packages in tree | Install size |
|---|---|---|---:|---:|
| esbuild | 0.28.2 | MIT | 26 | 10.5 MB |
| Vite (uses Rolldown inside) | 8.4.6 | MIT | 53 | 36.6 MB |
| Rollup (+ node-resolve, terser) | 5.2.1 | MIT | 26 + plugins | 5.6 MB + plugins |
| Rolldown | 1.6.0 | MIT | 18 | 23.9 MB |
| tsc 7.1.2 (floor, no bundling) | | Apache-2.0 | 21 | 35 MB |

Output sizes by bundler: vanilla 4,795 (esbuild), 4,947 (Vite), 4,687 (Rollup), 4,655 (Rolldown); Lit 18,862 (esbuild), 23,254 (Vite), 19,176 (Rollup), 19,189 (Rolldown).

The phase owner rebuilt the four library tiles and got the same raw sizes to the byte. A Svelte build with production conditions is 73,374 bytes, so its size is not a development build. The start times were not repeated. A library is a fixed cost that every card shares: the difference per card gets smaller as the panel grows, and that was not measured.

Licenses of everything that ends up in a bundle: MIT, BSD-3-Clause or Apache-2.0, all compatible with AGPL-3.0. Lit has 2 transitive runtime dependencies, Preact none, Svelte 4.

Other facts that matter:

- Home Assistant's own frontend is built on Lit, so Lit shares conventions with the host (custom elements, `hass` property, context).
- Hostile names (hard rule 6) must never be inserted as raw HTML. Lit and Preact escape by default; a vanilla component needs a rule and a lint check for every `innerHTML`.
- The demo house runs the same code outside Home Assistant (`HomeSource`), so the library must not need Home Assistant.

## Options

1. **Vanilla web components, esbuild.** No runtime, smallest, we own rendering, escaping and updates.
2. **Lit, esbuild.** About 14 KB raw more than vanilla; familiar to Home Assistant developers and agents; templates escape text.
3. **Preact, esbuild.** About 12 KB raw more; large ecosystem; needs a shadow-DOM wrapper for each card.
4. **Svelte, esbuild or Vite.** About 73 KB raw for one tile; compiler-based. Much larger than the others for a small tile.
5. **Lit or vanilla with Vite.** Vite adds a dev server and plugins; its Lit bundle is 4.4 KB larger than esbuild's in this measurement.

## Votes

| Voter | Angle | Choice | Reason | Strongest argument against |
|---|---|---|---|---|
| 1 | Simplicity and upkeep | Lit, esbuild | Vanilla means owning rendering, escaping and updates for every card. esbuild is one small tool with the smallest Lit bundle | Vanilla has no dependency that can break. esbuild is still 0.x, and Vite has a ready dev server |
| 2 | Security and failure | Lit, esbuild | Text is escaped by default, so one slip in one card is not a script injection. Half of Vite's package tree and no plugins | Lit puts four third-party packages in every browser. esbuild is a native binary with an install script |
| 3 | User and existing conventions | Lit, esbuild | Home Assistant's frontend uses the same Lit version, so contributors and agents know it. Users notice no difference between bundlers | Lit's first animation frame was slower at 4x throttling (51 ms, vanilla 32 ms). Home Assistant itself uses rspack and Vite |

## Result

**Lit 3.3.3 with esbuild 0.28.2**, both 3 to 0.

Conditions:

- Bundle our own pinned Lit, never borrow the copy of Home Assistant.
- A lint rule bans `unsafeHTML`, `unsafeSVG`, `unsafeStatic`, `innerHTML`, `outerHTML`, `insertAdjacentHTML` and `eval`.
- Escaping does not make an address or a style safe: every `href`, `src` or `style` with data from Home Assistant goes through one allowlist helper.
- Use `static properties`, no decorators.
- esbuild does not check types and adds no polyfills: a type check and a check on browser APIs run separately (0.4).
- 0.4 proves that the build works from the frozen lock file with install scripts off.
- Measure again with a full page of cards on a slowed-down browser (1.10).

## Reason

Names and states from Home Assistant are hostile input, and Lit escapes them by default for a fixed cost of about 5 KB brotli. The best argument of the losing side: vanilla is smaller, has no dependency, and was faster in the throttled measurement.
