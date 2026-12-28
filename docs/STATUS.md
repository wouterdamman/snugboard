# Status

Last updated: 2026-12-28

## Current phase

Phase 0. Wave 1 is finished, wave 2 is running. See [phase 0](phases/phase-0.md).

| Step | State |
|---|---|
| 1. Project files | Done |
| 2. Plan for phase 0 | Approved by Wouter on 2026-12-28 |
| 3. Phase 0, wave 1 | 0.1 and 0.2 are done. Results in decisions [0005 to 0011](decisions/) and the [contract](contracts/0.1-interfaces.md) |
| 4. Phase 0, wave 2 | Running: 0.3, 0.4, 0.5 and 0.6 |

## Running

- 0.3 Threat model: done ([threat model](security/threat-model.md)). An independent reviewer attacked it and all 37 findings are processed. Eight risks wait for Wouter.
- 0.4 Pipeline: the toolchains, the backend, the container tests, the accessibility scan, the block on outside requests and the secret and dependency scans are on main. The lint repair, the workflows, the browser floor check and the package are next.
- 0.5 Demo house: the `HomeSource` contract, the fake source, the default, small, empty and huge house, the four networks and the repaired lock rule are on main. The demo page and the hostile house are next.
- 0.6 Design system: done. The [design guide](design-guide.md) and a sample room tile are on main.

## Blocked

- Nothing. Branch protection is active (ruleset "Protect main"). Required status checks are added in 0.4, once the check names exist.

## Questions for Wouter

The work continues tonight without waiting ([0012](decisions/0012-night-run-without-waiting.md)). Choices made as a placeholder, for Wouter to confirm or change:

- **Roller shutters** ask for a confirmation, like a garage door. To undo: add `shutter` to `HARMLESS_COVER_CLASSES` in `frontend/src/home/deliberate.ts`.
- **Choices of taste** in the [design guide](design-guide.md), under "Placeholders, Wouter decides". Each one says how to undo it.
- **Eight remaining risks** ([threat model](security/threat-model.md), section 8). Nobody accepted them for Wouter. Each one has a plain description and advice.

Open questions that do not block phase 0 are in [PROJECT.md](PROJECT.md), section 8.

## Next

Finish 0.3 to 0.6 and report wave 2 to the product owner. Then 0.7 and 0.8. Stop at the end of phase 0 for Fable's report and Wouter's gate.

## Not proven yet

- The real companion apps, a real wall tablet and a device with a notch. The apps were only simulated in a browser.
- Any browser near the chosen floor ([0008](decisions/0008-browser-floor.md)). The floor is a target until then.
- A Home Assistant beta that is newer than stable. The beta image equals 2026.12.3 today.

## Good to know

- The proof code of 0.1 is on the `proof/*` branches. They are never merged.
- After a fresh clone, run `scripts/install-hooks.sh` to install the private data check.
- `docs/private/` is ignored by git. It is missing from a fresh clone or a new worktree, and it is not backed up by GitHub.
