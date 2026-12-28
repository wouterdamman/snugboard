# Phase 0: Foundation

Status: Not started. The detailed plan is made in step 2 and needs Wouter's approval.

Taken from [PROJECT.md](../PROJECT.md), section 6. If the two differ, PROJECT.md wins.

**Goal:** solid ground, so that later teams never have to stop and repair it.

## Sub-phases and dependencies

| # | Sub-phase | Delivers | Depends on |
|---|---|---|---|
| 0.1 | Technical research | Answers to section 3.5, with a small working proof for each. Decisions recorded | none |
| 0.2 | Repository and rules | Structure, AGPL-3.0, `AGENTS.md`, `CONTRIBUTING.md`, `SECURITY.md`, code of conduct, issue and PR templates | none |
| 0.3 | Threat model | What can go wrong, who could abuse it, and which measure covers it | 0.1 |
| 0.4 | Pipeline | Build, lint, tests, scans, versioning, signed releases in the format the Marketplace expects | 0.1, 0.2 |
| 0.5 | Demo house | Invented home that runs in a browser without Home Assistant. Also has slow, offline, empty and huge variants | 0.1 |
| 0.6 | Design system | Colours, type, spacing, themes and states as tokens, taken from the current design. Contrast checked | 0.2 |
| 0.7 | Installation route for Wouter | A way to load private builds in his Home Assistant next to the current dashboard | 0.4 |

**In parallel:** 0.1 and 0.2 first. Then 0.3 to 0.6. Then 0.7.

**Done when:** a change on a branch is built, tested and visible in the demo house without manual work, and one sample tile matches the current design in all themes.

## Gate

Question for Wouter: **Does the demo look like my dashboard?**

The gate opens only after an independent report from Fable and Wouter's explicit approval. Phase 1 does not start before that.
