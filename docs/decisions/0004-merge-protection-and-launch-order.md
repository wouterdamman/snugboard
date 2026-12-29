# 0004: Merge protection and launch order

- **Date:** 2026-12-28
- **Status:** accepted. The moment of going public is replaced by [0015](0015-public-during-development.md)
- **Decided by:** Wouter

## Question

How is "nothing merges red" enforced, and when does the final review happen?

## Options

1. **GitHub Pro** with branch protection, or a merge script that can be bypassed.
2. **Final review** before or after the repository goes public.

## Result

GitHub Pro. The merge script is used until it is active. The final review of security, privacy and git history happens before the repository goes public, so 4.6 and 4.7 changed places.

## Reason

A rule that GitHub enforces is stronger than an agreement between agents. A leak has to be found before the public can see it.
