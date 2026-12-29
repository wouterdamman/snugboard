# Status

Last updated: 2026-12-29

## Current phase

Phase 0. All sub-phases are finished. Fable reviewed it: no critical or high security finding, but the gate is not passed yet. One wave of repairs follows, then Fable checks those repairs. See [phase 0](phases/phase-0.md).

| Step | State |
|---|---|
| 1. Project files | Done |
| 2. Plan for phase 0 | Approved by Wouter on 2026-12-28 |
| 3. Phase 0, wave 1 | 0.1 and 0.2 are done. Results in decisions [0005 to 0011](decisions/) and the [contract](contracts/0.1-interfaces.md) |
| 4. Phase 0, wave 2 | Done: 0.3, 0.4, 0.5 and 0.6 |
| 5. Phase 0, wave 3 | Done: 0.7 and 0.8 |
| 6. Fable's review of phase 0 | Done on commit e259f9c. Tests and reproductions are on the branch `review/phase-0` |
| 7. Repairs after the review | See below. Fable checks them again |
| 8. Wouter's gate | The look is approved ([0013](decisions/0013-look-tap-and-shutters.md)). Waits for Fable's second check |

## Finished in wave 2

- 0.3 Threat model: [threat model](security/threat-model.md). An independent reviewer attacked it and all 37 findings are processed. Eight risks wait for Wouter.
- 0.4 Pipeline: checks, browser tests, container tests, the release package, scans for secrets, dependencies, workflows, licences and lock files, hassfest, and a monthly run on the Home Assistant beta. The HACS validation waits until the repository is public, because HACS refuses private repositories.
- 0.5 Demo house: five houses, four networks and the demo page (`pnpm demo`). A tap on a room tile opens a placeholder room page, and a separate lamp button switches the lights.
- 0.6 Design system: the [design guide](design-guide.md) and a sample room tile.

## Finished in wave 3

- 0.7 Installation route: [the guide](install-private.md), the script `scripts/install-private.py`, and a rehearsal in a throwaway Home Assistant (check `Containers / rehearsal`): install, upgrade, roll back and remove, with the existing dashboards unchanged after every step. Nobody has followed the guide without help yet; that is part of Fable's review. Nothing was installed in the real home.
- 0.8 Integration: one colour of the tile changed on a branch (#65, closed), all checks were green, and `pnpm demo:pr 65` opened the demo house that CI built.

## Repairs after Fable's review

- Room tile and speed (#70): the lamp button when a light fails, answers slowly or the data is old, the names for screen readers, numbers from Home Assistant, the check for a deliberate step, and a slowed-down speed test on every pull request.
- Installation and checks: the [guide](install-private.md) works from an empty folder and names a checksum that exists for every commit on `main`, the rehearsal waits until Home Assistant has fully started and saved its own dashboards, and a change to a document that a test reads runs that test.
- For later: the findings about the settings are in [phase 2](phases/phase-2.md), two points before going public in [phase 4](phases/phase-4.md).

## Running

- The repairs above. After them nothing merges to main until Fable has checked them.

## Blocked

- Nothing. Branch protection is active (ruleset "Protect main") with eight required checks, and `v*` tags cannot be moved or deleted (ruleset "Protect version tags"), listed in [CONTRIBUTING.md](../CONTRIBUTING.md).

## Questions for Wouter

The work continues tonight without waiting ([0012](decisions/0012-night-run-without-waiting.md)). Wouter already judged the look, the tap on a room tile and the roller shutters ([0013](decisions/0013-look-tap-and-shutters.md)). Still open for him:

- **Choices of taste** in the [design guide](design-guide.md), under "Placeholders, Wouter decides". Each one says how to undo it.
- **The speed test**: which slowed-down tablet we measure on ([PROJECT.md](PROJECT.md), section 5.4). The placeholder is a processor 4 times slower on 1.6 Mbit/s. On a much slower setting (6 times slower, "Slow 3G") the first view took about 3.1 seconds, over the budget of 2.
- **Eight remaining risks** ([threat model](security/threat-model.md), section 8). Nobody accepted them for Wouter. Each one has a plain description and advice.

Open questions that do not block phase 0 are in [PROJECT.md](PROJECT.md), section 8.

## Next

Fable's check of the repairs, then Wouter's gate. Phase 1 starts after both.

## Not proven yet

- The real companion apps, a real wall tablet and a device with a notch. The apps were only simulated in a browser.
- Any browser near the chosen floor ([0008](decisions/0008-browser-floor.md)). The floor is a target until then.
- The installation on Home Assistant OS, through its terminal or a network share. The rehearsal uses Home Assistant Container on Linux.
- The HACS validation (see 0.4), and whether a webhook that allows GET can be fired by a picture (F14 in the threat model; we assume it can).

## Good to know

- The proof code of 0.1 is on the `proof/*` branches. They are never merged.
- After a fresh clone, run `scripts/install-hooks.sh` to install the private data check.
- `docs/private/` is ignored by git. It is missing from a fresh clone or a new worktree, and it is not backed up by GitHub.
