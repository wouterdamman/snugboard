# 0007: Icons

- **Date:** 2026-12-28
- **Status:** proposed
- **Decided by:** a vote

## Question

Where do the icons come from? The panel must work offline, so nothing is fetched at run time. Fonts are system fonts only (plan review G6).

## Facts

Measured with the Lit and the vanilla tile, branch `proof/0.1.5-tools`.

| Option | Size | License facts |
|---|---|---|
| `@mdi/js` 7.4.47, 12 icons, tree-shaken | Lit bundle 18,862 bytes raw, vanilla 4,795 | The package says Apache-2.0. Its LICENSE says some icons are Apache-2.0 and the others are "redistributed under their respective licenses". The licenses of the 12 icons were not checked one by one |
| 12 hand-made inline SVG paths | Lit bundle 16,552 bytes, vanilla 2,509 (about 2.3 KB less) | Project code under AGPL-3.0. The paths in the proof are simple geometric shapes made for the measurement, not final artwork |
| `@mdi/font` 7.4.47 icon font | CSS 346,626 bytes raw (42,396 brotli) plus woff2 403,216 bytes | Same mixed license note. Whole set, about 750 KB raw, not measured in a page |

Home Assistant's own icon names (`mdi:lightbulb`) come from users' entities; the panel maps a name to a path and falls back to a generic icon, so a set of 12 is not enough for the whole product. Home Assistant itself ships the full mdi set to the browser.

## Options

1. **`@mdi/js`, only the icons used, after a per-icon license check.** Matches Home Assistant's `mdi:` names.
2. **Own icon set.** Smallest and fully ours, but design work and a gap for every `mdi:` name a user picks.
3. **Icon font.** Simple to use, about 400 KB, not tree-shakeable. Not recommended by the measurements.

## Votes

| Voter | Angle | Choice | Reason | Strongest argument against |
|---|---|---|---|---|
| 1 | Simplicity and upkeep | | | |
| 2 | Security and failure | | | |
| 3 | User and existing conventions | | | |

## Result

Open until the vote has been held.

## Reason

Open.
