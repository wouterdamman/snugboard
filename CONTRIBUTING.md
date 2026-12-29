# Contributing

Snugboard is in early development and does not accept outside contributions yet. This is a first version of the rules that will apply.

- **Language:** everything in this repository is in English. Translations of the interface are the exception.
- **License:** contributions are published under [AGPL-3.0](LICENSE).
- **Origin:** do not copy code, icons or images without a compatible license. Name the source when you reuse something.
- **Privacy:** no addresses, names of residents, network details, real entity ids or screenshots of a real home. Use the demo house.
- **Changes:** one topic per branch and pull request. Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/), for example `feat: add lamp card`.
- **Quality:** build, lint, tests, accessibility checks and security scans must pass before a merge.
- **Merging:** the ruleset "Protect main" on GitHub applies to everyone, with no bypass:
  - changes reach `main` only through a pull request;
  - only squash merges are allowed, and the history stays linear;
  - no force pushes and no deleting `main`;
  - review threads must be resolved before a merge;
  - no approving review is required, because all agents work under one account.

  Nine checks are required, and only GitHub Actions can report them: `Checks / frontend`, `Checks / python`, `Checks / private-data-check`, `Browser / chromium`, `Containers / current`, `Containers / package`, `Containers / rehearsal`, `Scans / secrets` and `Scans / supply chain`. `Marketplace` and `Beta` are not required: they do not run on every pull request. A second ruleset, "Protect version tags", blocks moving and deleting `v*` tags. They always report. When a pull request has nothing for a check to do, it skips its steps and ends green. A branch from before 2026-12-28 needs a rebase before its checks report.

  Do not rename a job in `.github/workflows/`: a required check with the old name would never report, and nobody could merge. Agree on it with the product owner first, because the ruleset has to change at the same moment.

  GitHub does not test the combination with a newer `main`. Whoever merges tests the branch together with the current `main` first, and writes the result in the pull request.
- **Decisions:** larger choices are recorded in [docs/decisions/](docs/decisions/).
- **Security problems:** follow [SECURITY.md](SECURITY.md), never a public issue.

## Commands

The same commands run locally and in CI. Node and pnpm versions are pinned in `.node-version` and `package.json`.

```sh
pnpm install --frozen-lockfile   # install scripts of dependencies are off (.npmrc)
pnpm check                       # lint, types and unit tests of both languages (check:js and check:py)
pnpm build                       # builds the frontend into custom_components/snugboard/frontend/
pnpm test:browser                # panel in Chromium at phone, tablet and desktop size
pnpm demo                        # builds, then serves the demo house on http://127.0.0.1:4173/demo.html (PORT=5000 pnpm demo for another port)
pnpm demo:pr 63                  # opens the demo house that CI built for pull request 63, without building (needs gh, kept for 7 days)
```

Where tests live (one definition in `scripts/test-layout.mjs`, used by the runners and by the guard in `pnpm check`):

- Unit tests: `frontend/tests/unit/**/*.test.ts`, subfolders allowed. Run with `node --test`.
- Browser tests: `frontend/tests/browser/**/*.spec.ts`, run by Playwright.
- A test file anywhere else, in any script extension, turns `pnpm check` red and the guard names it. So does a runner that finds zero tests.

Python: `uv sync` once, then `pnpm check:py` (ruff, mypy, test guard, pytest) or `uv run pytest --ha-version 2026.12.3`
for the tests against a Home Assistant container. `pnpm check` runs the frontend and the Python checks.
