# Status

Last updated: 2026-12-28

## Current phase

Phase 0. Wave 1 is finished, wave 2 has not started. See [phase 0](phases/phase-0.md).

| Step | State |
|---|---|
| 1. Project files | Done |
| 2. Plan for phase 0 | Approved by Wouter on 2026-12-28 |
| 3. Phase 0, wave 1 | 0.1 and 0.2 are done. Results in decisions [0005 to 0011](decisions/) and the [contract](contracts/0.1-interfaces.md) |
| 4. Phase 0, wave 2 | Waits for the product owner |

## Running

Nothing.

## Blocked

- Nothing. Branch protection is active (ruleset "Protect main"). Required status checks are added in 0.4, once the check names exist.

## Questions for Wouter

None right now. Open questions that do not block phase 0 are in [PROJECT.md](PROJECT.md), section 8.

## Next

Start wave 2 (0.3 to 0.6) after the product owner's go. The lead of 0.5 first defines `HomeSnapshot` and `ActionRequest`. Stop at the end of phase 0 for Fable's report and Wouter's gate.

## Not proven yet

- The real companion apps, a real wall tablet and a device with a notch. The apps were only simulated in a browser.
- Any browser near the chosen floor ([0008](decisions/0008-browser-floor.md)). The floor is a target until then.
- A Home Assistant beta that is newer than stable. The beta image equals 2026.12.3 today.
- The issue forms on GitHub. They match the published schema, but GitHub's API does not list them.

## Good to know

- The proof code of 0.1 is on the `proof/*` branches. They are never merged.
- After a fresh clone, run `scripts/install-hooks.sh` to install the private data check.
- `docs/private/` is ignored by git. It is missing from a fresh clone or a new worktree, and it is not backed up by GitHub.
