# 0006: Test tools for the frontend

- **Date:** 2026-12-28
- **Status:** accepted
- **Decided by:** a vote of three independent agents

## Question

Which tools run the unit tests and the browser, accessibility and speed tests?

## Facts

Measured on the same tile, branch `proof/0.1.5-tools`, folder `proof/0.1.5/`.

| Tool | Version | License | Packages in tree | Install size | Result on the tile |
|---|---|---|---:|---:|---|
| `node --test` (built in) | Node 26.15.1 | n/a | 0 | 0 | 2 of 2 pass |
| Vitest | 5.1.2 | MIT | 84 | 41.8 MB | 2 of 2 pass |
| playwright-core with the installed Chrome (`channel: "chrome"`) | 1.66.1 | Apache-2.0 | 0 | 14.1 MB | runs the behaviour and re-render check in all 13 builds |
| Web Test Runner | 1.0.1 | MIT (no LICENSE file in the package) | 293 | 61.7 MB | ran and passed |

Not checked: the full `@playwright/test` runner and an accessibility scanner (phase 0.4 picks the scanner). Playwright's own browsers were not downloaded; the proof used the installed Chrome. A CI machine would need a browser download or an installed one.

## Options

1. **`node --test` for unit tests plus Playwright for the browser.** No test framework dependency.
2. **Vitest plus Playwright.** Watch mode, mocks, TypeScript out of the box, 84 more packages.
3. **Web Test Runner plus Playwright.** Runs unit tests in a real browser, 293 packages.

## Votes

| Voter | Angle | Choice | Reason | Strongest argument against |
|---|---|---|---|---|
| 1 | Simplicity and upkeep | 1 | No extra packages, and one clear rule: logic in `node --test`, everything with a page in Playwright | Vitest has richer mocks, watch mode and TypeScript |
| 2 | Security and failure | 1 | Test tools run next to the source, so fewer packages means fewer ways in. The tests that matter for security need a real browser anyway | Tests that are awkward to write do not get written |
| 3 | User and existing conventions | 2 | Home Assistant's frontend uses Vitest and Playwright, so contributors know them | 84 more packages, while `node --test` passed the same tests |

## Result

**Option 1: `node --test` for logic, Playwright for the browser**, 2 to 1.

Conditions, all for 0.4:

- Prove that `node --test` runs our TypeScript, directly or after a build with esbuild. The proof used JavaScript only.
- Record the package count of `@playwright/test` before adopting that runner. The proof used `playwright-core`.
- Pin Node, Playwright and the browser version. Keep logic in modules that do not touch the page.

## Reason

The same tests pass without 84 extra packages. The best argument of the losing side: Vitest is what Home Assistant's contributors know, and it handles TypeScript and mocks out of the box.
