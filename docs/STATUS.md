# Status

Last updated: 2026-12-29

## Current phase

Phase 0. All sub-phases are finished. Fable's review and Wouter's gate are next. See [phase 0](phases/phase-0.md).

| Step | State |
|---|---|
| 1. Project files | Done |
| 2. Plan for phase 0 | Approved by Wouter on 2026-12-28 |
| 3. Phase 0, wave 1 | 0.1 and 0.2 are done. Results in decisions [0005 to 0011](decisions/) and the [contract](contracts/0.1-interfaces.md) |
| 4. Phase 0, wave 2 | Done: 0.3, 0.4, 0.5 and 0.6 |
| 5. Phase 0, wave 3 | Done: 0.7 and 0.8 |
| 6. Fable's review of phase 0 | Not started |
| 7. Wouter's gate | The look is approved ([0013](decisions/0013-look-tap-and-shutters.md)). Waits for Fable's report |

## Finished in wave 2

- 0.3 Threat model: [threat model](security/threat-model.md). An independent reviewer attacked it and all 37 findings are processed. Eight risks wait for Wouter.
- 0.4 Pipeline: checks, browser tests, container tests, the release package, scans for secrets, dependencies, workflows, licences and lock files, hassfest, and a monthly run on the Home Assistant beta. The HACS validation waits until the repository is public, because HACS refuses private repositories.
- 0.5 Demo house: five houses, four networks and the demo page (`pnpm demo`). A tap on a room tile opens a placeholder room page, and a separate lamp button switches the lights.
- 0.6 Design system: the [design guide](design-guide.md) and a sample room tile.

## Finished in wave 3

- 0.7 Installation route: [the guide](install-private.md), the script `scripts/install-private.py`, and a rehearsal in a throwaway Home Assistant (check `Containers / rehearsal`): install, upgrade, roll back and remove, with the existing dashboards unchanged after every step. Nobody has followed the guide without help yet; that is part of Fable's review. Nothing was installed in the real home.
- 0.8 Integration: one colour of the tile changed on a branch (#65, closed), all checks were green, and `pnpm demo:pr 65` opened the demo house that CI built.

## Running

- Nothing. No merges to main until Fable's report, except repairs that the product owner asks for.

## Blocked

- Nothing. Branch protection is active (ruleset "Protect main") with eight required checks, and `v*` tags cannot be moved or deleted (ruleset "Protect version tags"), listed in [CONTRIBUTING.md](../CONTRIBUTING.md).

## Questions for Wouter

The work continues tonight without waiting ([0012](decisions/0012-night-run-without-waiting.md)). Wouter already judged the look, the tap on a room tile and the roller shutters ([0013](decisions/0013-look-tap-and-shutters.md)). Still open for him:

- **Choices of taste** in the [design guide](design-guide.md), under "Placeholders, Wouter decides". Each one says how to undo it.
- **Eight remaining risks** ([threat model](security/threat-model.md), section 8). Nobody accepted them for Wouter. Each one has a plain description and advice.

Open questions that do not block phase 0 are in [PROJECT.md](PROJECT.md), section 8.

## Next

Fable's report on phase 0, then Wouter's gate. Phase 1 starts after both.

## Not proven yet

- The real companion apps, a real wall tablet and a device with a notch. The apps were only simulated in a browser.
- Any browser near the chosen floor ([0008](decisions/0008-browser-floor.md)). The floor is a target until then.
- The HACS validation (see 0.4), and whether a webhook that allows GET can be fired by a picture (F14 in the threat model; we assume it can).

## Good to know

- The proof code of 0.1 is on the `proof/*` branches. They are never merged.
- After a fresh clone, run `scripts/install-hooks.sh` to install the private data check.
- `docs/private/` is ignored by git. It is missing from a fresh clone or a new worktree, and it is not backed up by GitHub.
