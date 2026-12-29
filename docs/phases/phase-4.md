# Phase 4: Launch

Status: Not started. Blocked by the gate of phase 3.

Taken from [PROJECT.md](../PROJECT.md), section 6. If the two differ, PROJECT.md wins.

**Goal:** people see it, get it, and it works right away.

## Sub-phases and dependencies

| # | Sub-phase | Delivers | Depends on |
|---|---|---|---|
| 4.1 | Documentation site | A page per card and per setting, for people and AI agents. Works from the same source as the code | Phase 2 |
| 4.2 | Look of the project | Logo, icon and social images. Domain and trademark check of the name | none |
| 4.3 | Live demo | The demo house online, including the pencil, without installation | 0.5, Phase 2 |
| 4.4 | README and media | Clear first line, screenshots, short video, supported versions and tablets | 4.2, 4.3 |
| 4.5 | Community | Discussions, public roadmap, translation guide, device report form | 4.1 |
| 4.6 | Final check | Fable: full security, privacy, accessibility and license review, including the git history | 4.1, 4.4 |
| 4.7 | Quiet release | Public repository, installed by hand through the Marketplace, small group of testers | 4.6 |
| 4.8 | Default list and announcement | Request for the Marketplace's default list. Posts for Reddit and other platforms, as drafts for Wouter | 4.7 |

**Supported tablets** has two lists: **tested by us**, and **reported by users**. Users add a device through a pull request with a fixed form: device, browser, Home Assistant version and how it runs.

**Done when:** a new user goes from the README to a working dashboard in under 10 minutes **[proposal]**, both by hand and through an AI agent.

**Later:** a community gallery of shared layouts.

## Security acceptance points

From the [threat model](../security/threat-model.md). Short extra points for the gate:

- The documentation site and the live demo take no address or token from the URL and make no outside request (T49).
- The repository is public since 2026-12-29, before the launch ([0015](../decisions/0015-public-during-development.md)). Tag protection and approval for workflow runs from forks are on. The passkey is Wouter's own statement. Before the first release: decide on a code owners rule for the safety-critical paths (T38, T42, T44).
- Private vulnerability reporting is on since 2026-12-29. Before the first release: check that `SECURITY.md` points to it (T42).
- The licence texts of the icons (Apache 2.0) and of Lit (BSD 3-Clause) travel with the demo that CI builds. The same is needed for the panel package as soon as it holds icons.

## Gate

Question for Wouter: **Release it? Post it?**

The gate opens only after an independent report from Fable and Wouter's explicit approval.
