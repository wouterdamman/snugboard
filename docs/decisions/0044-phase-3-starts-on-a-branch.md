# 0044: Phase 3 starts on a branch, before the gate of phase 2

- **Date:** 2026-12-31
- **Status:** accepted
- **Decided by:** Wouter. Passed on by the product owner. No vote

## Question

Rule 9 of [CLAUDE.md](../../CLAUDE.md) says that a phase does not start before Wouter passed the gate of the one before it. Wouter judges phase 2 later. Does the work wait?

## Result

No. Phase 3 starts now, on the branch `phase-3`.

- **The gate of phase 2 is not passed.** Wouter still judges it, and nothing here says how.
- Nothing of phase 3 goes to `main` before that. There is one draft pull request, so the checks run.
- Repairs of phase 2 still go to `main`, and `main` is merged into `phase-3` after them.
- Only 3.2 and the block on top of Home start now. The other modules of 3.3, and 3.4 and 3.5, wait for the inventory and for his choice.

## The argument against

Phase 3 builds on something that can still change. If Wouter wants another gear menu or another format, a part is done twice.

## To undo

Close the pull request and delete the branch. `main` does not notice.
