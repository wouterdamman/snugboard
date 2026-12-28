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

Checked by the phase owner on 2026-12-28:

- **License per icon.** The metadata of `@mdi/svg` 7.4.47 has an author for each of the 7,447 icons, but no license field. The license text only says that icons are Apache-2.0 or "redistributed under their respective licenses". A per-icon check cannot be completed from the package alone: each icon needs a traceable source. 1,412 icons have Google as author.
- **Google's Material icons** (`google/material-design-icons`) are Apache-2.0 for the whole repository. Not measured in a tile.
- **Home Assistant's own icon element.** `ha-icon` is defined inside our panel on 2026.11.0 and 2026.12.3. It drew `mdi:lightbulb` from files that Home Assistant serves itself (`/static/mdi/*.json`) and drew an empty icon for an unknown name. It is not a documented interface, it does not exist in the demo house, and the contract says the panel reads nothing from the page except its four properties.

Home Assistant's own icon names (`mdi:lightbulb`) come from users' entities; the panel maps a name to a path and falls back to a generic icon, so a set of 12 is not enough for the whole product. Home Assistant itself ships the full mdi set to the browser.

## Options

**Hard requirement, not open to the vote:** no icon is shipped without a recorded source and a license that fits AGPL-3.0. With `@mdi/js` that means a check per icon.

1. **`@mdi/js`, only the icons used, after a per-icon license check.** Matches Home Assistant's `mdi:` names.
2. **Own icon set.** Smallest and fully ours, but design work and a gap for every `mdi:` name a user picks.
3. **Icon font.** Simple to use, about 400 KB, not tree-shakeable. Not recommended by the measurements.
4. **Google's Material icons, only the icons used.** One license for the whole set, recorded once. Names differ from `mdi:`, so a small mapping is needed, and some home icons may be missing (not checked).

**Second question: an `mdi:` name that is not in our set**, for example one that a user gave to an entity.

- **A.** Always show our own icon for that type of entity. No dependency on Home Assistant's internals. The user's choice of icon is not shown.
- **B.** Inside Home Assistant, use `ha-icon` through one small adapter behind `HomeSource`, and fall back to A when it is missing, in the demo house, or for an unknown name. Needs a change of the contract and a test on every supported version.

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
