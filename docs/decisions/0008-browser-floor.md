# 0008: Lowest supported browsers

- **Date:** 2026-12-28
- **Status:** accepted
- **Decided by:** a vote of three independent agents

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

The first round (2 to 1 for option 2) does not count. The text then said that no source was found about old wall tablets, which was wrong. All three voted again on the corrected text, without seeing each other's votes.

| Voter | Angle | Choice | Reason | Strongest argument against |
|---|---|---|---|---|
| 1 | Simplicity and upkeep | 2 | Option 1 limits every card for years, and mistakes do not show in the browser that agents test with | Option 2 drops named devices that Home Assistant supports on purpose |
| 2 | Security and failure | 1 (was 2) | Under option 2 such a tablet loses the whole panel. The known gaps of option 1 can be fixed in shared styles | Newer features can fail silently, and nobody has run a real old browser |
| 3 | User and existing conventions | 1 | Someone whose tablet runs Home Assistant expects this dashboard to work there too | No numbers of users, and the tablets may be too slow anyway |

## Result

**Option 1: Home Assistant's legacy floor**, 2 to 1. Chrome and Android WebView 67, Edge 79, Firefox 98, Safari and iOS 15.4, Samsung Internet 9.

It is a **target, not a claim**, until a real browser near Chrome 67 to 70 and Safari 15.4 has been tested.

Conditions:

- Focus: one shared style with a plain `:focus` ring that only `:focus:not(:focus-visible)` removes. Never put `:focus-visible` in a list with other selectors. Without a proven fallback this option fails WCAG 2.2 AA.
- Motion: animate only inside `@media (prefers-reduced-motion: no-preference)`, because Chrome below 74 does not know the setting.
- Spacing: grid `gap` or margins instead of flex `gap`. Tap targets stay large enough.
- CI checks CSS and browser APIs against this floor (0.4). esbuild cannot target Samsung Internet, so that needs its own check.
- Below the floor, or when the bundle does not load: a readable message from a small loader in old syntax, never an empty page.
- Old browsers may lose blur or animation, never controls, readable text or focus.
- If a real test shows a problem that shared styles cannot fix, vote again. Option 2 is the fallback.

## Reason

Old wall tablets are a target of the plan, and Home Assistant keeps this floor for the same devices. The best argument of the losing side: it restricts every card for years, and nobody has shown a working test on such a browser yet.
