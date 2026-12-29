# 0014: The Home Assistant version matrix runs weekly

- **Date:** 2026-12-29
- **Status:** accepted
- **Decided by:** Wouter

## Question

How often do the container tests run on both the oldest supported and the current version of Home Assistant?

## Options

1. **Every night**, as before: about 14 billed minutes per run, about 420 a month on a private repository.
2. **Every week:** about 60 minutes a month.

## Result

Every Monday at 04:17 UTC, and by hand when needed.

## Reason

Both versions are pinned, so a night without commits repeats the same test. Standard runners are free for a public repository, but a run that cannot find anything new is still waste.

**Accepted downside:** the oldest version is tested only in this matrix, so a break there can go unnoticed for up to a week. Run the matrix by hand before every release and after a change of a pinned version.
