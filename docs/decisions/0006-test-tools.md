# 0006: Test tools for the frontend

- **Date:** 2026-12-28
- **Status:** proposed
- **Decided by:** a vote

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
| 1 | Simplicity and upkeep | | | |
| 2 | Security and failure | | | |
| 3 | User and existing conventions | | | |

## Result

Open until the vote has been held.

## Reason

Open.
