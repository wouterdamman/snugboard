# 0007: Icons

- **Date:** 2026-12-28
- **Status:** accepted
- **Decided by:** a vote of three independent agents

## Question

Where do the icons come from? The panel must work offline, so nothing is fetched at run time. Fonts are system fonts only (plan review G6; since 2026-12-31 a person can choose one of two fonts that come with the integration, [0043](0043-a-choice-of-font-and-a-way-back.md)).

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

**Source of the icons**

| Voter | Angle | Choice | Reason | Strongest argument against |
|---|---|---|---|---|
| 1 | Simplicity and upkeep | 4 | One license, recorded once. With `@mdi/js` every new icon needs research | Icons look slightly different from the rest of Home Assistant |
| 2 | Security and failure | 4 | An author field is not a license. One record covers the whole set | A wrong mapping can put a misleading icon on a lock or alarm |
| 3 | User and existing conventions | 4 | Meets the hard requirement, and the coverage of home icons looks good | Home Assistant uses `mdi:` names everywhere, so we maintain a mapping |

**A name that is not in our set**

| Voter | Angle | Choice | Reason | Strongest argument against |
|---|---|---|---|---|
| 1 | Simplicity and upkeep | A | B needs A as its fallback, so it is purely extra code on an undocumented element | A user who chose an icon sees it ignored |
| 2 | Security and failure | A | `ha-icon` can change in any update and fails silently | The same, it can look like a bug |
| 3 | User and existing conventions | B | People expect to see the icon they chose | Undocumented, and the demo house never shows this path |

## Result

**Option 4: Google's Material icons**, 3 to 0. **A: always our own icon for the type**, 2 to 1.

Use the **Material Symbols** set. The phase owner compared 48 names for the types and rooms of phase 1 with Google's lists: Material Symbols has all 48, the older Material Icons misses 10, for example smoke, CO, vacuum and motion. Only names were compared, not how they look.

Conditions:

- Copy only the paths we use from one pinned commit, with the license text and a source list that CI checks.
- A gap is filled with our own drawing, recorded as project code.
- One lookup function that only accepts names in our own list, so that B can be added later without touching the cards.
- The limitation is documented. Phase 2.5 can offer a choice from our own set.
- Locks, garage doors and alarms always have text next to the icon.

## Reason

One license for the whole set meets the hard requirement without research per icon. The best argument of the losing side: people who chose an icon in Home Assistant expect to see it, and `ha-icon` does work inside the panel today.
