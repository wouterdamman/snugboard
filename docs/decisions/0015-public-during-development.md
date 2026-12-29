# 0015: The repository is public during development

- **Date:** 2026-12-29
- **Status:** accepted
- **Decided by:** Wouter

## Question

Does the repository stay private until the launch in phase 4, or does it go public now?

## Options

1. **Private until the launch**, as in [0004](0004-merge-protection-and-launch-order.md). The checks use the monthly minutes that all private repositories of the account share.
2. **Public now**, after a check of everything that becomes visible. Standard runners are free for public repositories.

## Result

Public now. This is not the launch: there is no release and no announcement, and the README says that the project is in development. A release or a post still needs Wouter's explicit approval.

## Reason

The checks had used up the shared minutes, which also stopped the checks of other repositories. Going public cannot be undone, so these were searched first for private words, tokens, keys, addresses and network details: all branches and pull request refs, overwritten commits, the texts of issues and pull requests including their edit history, and the logs of all workflow runs. Nothing private was found.

Before Actions was switched on again: secret scanning with push protection, private vulnerability reporting, and approval by the owner for every workflow run from an outside contributor.

**Accepted downside:** the plans, the known risks and unfinished code are visible to everyone. The full final review (4.6) still happens before the first release.
