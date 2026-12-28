# 0008: Lowest supported browsers

- **Date:** 2026-12-28
- **Status:** proposed
- **Decided by:** a vote

## Question

Which browsers must the panel run on? Old wall tablets are a target, so the answer decides which syntax the build must lower and what that costs.

## Facts

Measured on branch `proof/0.1.6-floor`, folder `proof/0.1.6/`, with esbuild targets on the tiles of 0.1.5. Sizes are minified ES modules.

Home Assistant's own floor, read from the frontend package `home-assistant-frontend` 20261125.7 shipped in the 2026.12.3 image:

- Legacy build (`frontend_es5`) browserslist: iOS and Safari 15.4, Chrome 67, Edge 79, Firefox 98, Samsung 9. Source: `.browserslistrc` of the `home-assistant/frontend` repository at that tag (read through a page summary, not the verbatim file).
- Home Assistant loads its modern build (`frontend_latest`) only when an inline user-agent check in `index.html` matches (Chrome and Edge 132+, Firefox 134+, Safari and iOS 18.3+, Samsung 28+) and `Array.prototype.findLast` exists. Everything else gets the legacy build. A further check for BigInt and `dialog.showModal` shows an "unsupported browser" notice, so Safari 15.4 is the binding floor.

| Floor (esbuild target) | Vanilla tile raw / gzip / brotli | Lit tile | Preact tile |
|---|---|---|---|
| HA legacy: chrome67, edge79, firefox98, safari15.4 | 4,795 / 2,276 / 1,902 | 20,473 / 8,231 / 7,356 | 16,867 / 7,541 / 6,715 |
| HA modern gate (chrome132, safari18.3 and so on) | 4,795 / 2,276 / 1,902 | 18,862 / 7,728 / 6,890 | 16,680 / 7,448 / 6,626 |
| chrome90, safari14.1 | 4,795 / 2,276 / 1,902 | 19,666 / 7,946 / 7,113 | 16,680 / 7,448 / 6,626 |
| chrome109, safari16.4; chrome120, safari17; esnext | same as the modern gate | same | same |

The cost of the legacy floor over the modern one is small: +1,611 bytes raw for Lit (optional chaining and nullish coalescing lowered), +187 for Preact, 0 for vanilla. esbuild rejects `chrome90,safari14` (destructuring; cause not verified), and cannot target Samsung Internet at all.

Runtime features of the tile and where they first work (from `@mdn/browser-compat-data` 7.2.1): custom elements Chrome 54 and Safari 10.1, shadow DOM 53 and 10, flex `gap` 84 and 14.1, `:focus-visible` 86 and 15.4. On Chrome 67 to 85 the focus ring rule is dropped and flex `gap` is ignored, which would fail the accessibility requirement (visible focus) unless the design uses a fallback.

The phase owner rebuilt all targets and got the same sizes. Two corrections to the plan's assumptions: Safari 14.1 is below Home Assistant's own floor of 15.4, so a Safari floor under 15.4 has no use. How many wall tablets are stuck on which browser version is not known.

Why Home Assistant keeps this floor, from the comments in `.browserslistrc` at tag 20261125.7 (read in full by the phase owner): the floors are set on purpose, because usage statistics "do not represent old tablets and wall displays used as Home Assistant dashboards". It names Fire tablets with WebView 70 and later (Fire OS 5.6.4+ on the 2017 models, 6.3.1.2+ and 7), the first Chromecast (frozen at Chrome 70), old kiosk web views, and Samsung Internet 9 on old Galaxy tablets. It gives no numbers of users.

Built bundles for the legacy and modern targets ran in current Chrome only (render, click toggles, no console errors).

**Not tested:** any real old browser (Chrome 67, Safari 15.4, Samsung Internet, an old Android WebView), BrowserStack or a real wall tablet.

## Options

1. **Home Assistant's legacy floor** (Chrome 67, Safari 15.4). Everything Home Assistant itself runs on. Costs about 1.6 KB for Lit and needs fallbacks for `gap` and `:focus-visible` on Chrome below 86. Without a focus fallback this option fails WCAG 2.2 AA. A known pattern is a plain `:focus` ring that `:focus:not(:focus-visible)` removes, a rule that old browsers ignore. Not tested here.
2. **A middle floor: Chrome 90 and Safari 15.4.** Flex `gap` and `:focus-visible` work without fallbacks, Safari stays at Home Assistant's floor. Saves at most 0.8 KB for Lit, drops devices with Chrome 67 to 89 that Home Assistant still supports.
3. **Home Assistant's modern gate** (Chrome 132, Safari 18.3). Nothing lowered, but drops every device whose browser is older than Chrome 132 or Safari 18.3, the group the plan names as a target.

With every option, a real browser at the floor has to be tested in phase 0.4 or later. Until then the floor is a target, not a proven claim.

Only the size difference was measured. The size argument is weak either way: the whole difference is under 2 KB raw.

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
