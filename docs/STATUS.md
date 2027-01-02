# Status

Last updated: 2027-01-02

## Current phase

**Phase 2, edit mode: Wouter passed the gate on 2027-01-01 ([0055](decisions/0055-the-gate-of-phase-2.md)).** Fable checked the new setup and the new room tile (#121): nothing blocks and no alarm is lost. Two medium findings and two low ones are repaired in #122, one low one is written down in the contract, and two are issues ([what came out](phases/phase-2.md#found-by-fable-in-the-check-of-121)). See [phase 2](phases/phase-2.md).

| Phase | State |
|---|---|
| 0. Foundation | Finished. The product owner passed the gate provisionally ([0012](decisions/0012-night-run-without-waiting.md)). Wouter never judged that gate separately, and it no longer waits for his look: he approved the look ([0013](decisions/0013-look-tap-and-shutters.md)) and passed the gate of phase 1. [What was done](phases/phase-0.md#what-was-done) |
| 1. Engine | Closed. Wouter passed the gate on 2026-12-30, with three choices ([0028](decisions/0028-choices-at-the-gate-of-phase-1.md)). Fable's last check of 43cc47f: ready, only low findings. [What was done](phases/phase-1.md#what-was-done) |
| 2. Edit mode | Gate passed on 2027-01-01. Started on 2026-12-30. 2.1, the settings layers, is built. Fable checked it: no high finding, and the two medium and eight low ones are [handled](phases/phase-2.md#found-by-fable-in-21): [what settings can do now](settings.md). Step 1 of the rest is built: the base for editing (2.3a) and the check command (2.6a). Step 2 is on its way. The words of one language ([0035](decisions/0035-words-of-one-language.md)) and the pencil on the home (2.4) are built: move rooms with a finger, a mouse or buttons, and hide them. The gear menu (2.3b) is built too: the background, a colour of your own, the size of the text and what makes it easier to read. Our own colour picker ([0038](decisions/0038-our-own-colour-picker.md)) is in it, approved by Wouter. Settings can go into a file and back (2.7a), with two actions. Fable checked this step: no high finding, and the medium one is repaired. Step 3 is built: the safety settings (2.5b), the pencil of a room (2.5a) and the setup (2.2), a few questions the first time. Fable checked step 3: no high finding, two medium and six low; [handled](phases/phase-2.md#found-by-fable-in-step-3), except one that waits for the launch. Step 4 is built: [AGENTS.md](../AGENTS.md), [tried by two fresh agents](reviews/2026-12-31-agent-trial.md) (2.6b), and the page to save settings in a file or use one (2.7b). Fable's last check found no high finding, and its medium one and the low ones that matter are [handled](phases/phase-2.md#found-by-fable-in-the-last-check) (#117). Wouter looked at the demo on 2026-12-31 and chose another order for the setup and another form for "Words next to signs" ([0042](decisions/0042-order-of-the-setup-and-words-next-to-signs.md)), and asked for a way back and a choice of font ([0043](decisions/0043-a-choice-of-font-and-a-way-back.md)). They are merged after his yes (#116). Fable checked #116 and #117: ready for the gate, no high finding, and the medium one is [repaired](phases/phase-2.md#found-by-fable-in-the-check-of-116-and-117). The gate is open: Wouter has not passed it yet |
| 3. Wouter's house | 3.2 (modules), the controls (3.3a), the remote of a TV (3.3b) and Home on one screen ([0056](decisions/0056-home-on-one-screen.md)) are built, on the branch `phase-3`. Wouter chose the form of Home and of the Media page on 2027-01-01. Our files travel compressed ([0054](decisions/0054-compressed-files.md)): a room with controls is there after 1.2 seconds on the slow line of the test, and that was 2. Next: the Media page (its contract first), then Energy and the wall tablet, each after Wouter approved a sketch. Parts of phase 3 go to `main` one by one, each after Fable checked it, and the first one after Wouter has seen Home in the demo |

The repository is public since 2026-12-29 ([0015](decisions/0015-public-during-development.md)). It is not a launch: there is no release and no announcement.

## Blocked

- Nothing. GitHub Actions works again: the checks are free for a public repository. Both supported versions of Home Assistant are tested every Monday ([0014](decisions/0014-weekly-version-matrix.md)); a pull request is tested on the current one.
- Branch protection is active (ruleset "Protect main") with nine required checks, and `v*` tags cannot be moved or deleted (ruleset "Protect version tags"), listed in [CONTRIBUTING.md](../CONTRIBUTING.md).

## Questions for Wouter

The work continues without waiting ([0012](decisions/0012-night-run-without-waiting.md)). Wouter already judged the look, the tap on a room tile and the roller shutters ([0013](decisions/0013-look-tap-and-shutters.md)). Still open for him:

- **Choices of taste** in the [design guide](design-guide.md), under "Placeholders, Wouter decides". Each one says how to undo it.
- **New choices of phase 1** that are easy to undo, in the same list: the words and the 0.8 second wait of the confirmation dialog, and "Check sensor" as the Dutch text too.
- **New choices of the cards** (1.4), in the same list: the room tile asks for attention for an open garage door or gate, "Old data" has an icon there, and a card that does not report shows no control and how long it has been silent.
- **The new form of the cards**: thermostat and media player take two columns ([0017](decisions/0017-thermostat-and-media-cards.md), vote 3-0). "Last changed" stands only on doors, windows, garage doors, gates, motion and locks, and after a day on detectors, the alarm panel, temperature and humidity. On old data a calm lock, door or detector says "Not known" with the last known state under it, and the room tile does the same: that is a safety rule, the words are a placeholder.
- **The size limits** are placeholders. The first load of the panel may be 116.5 kB, our own code in the first load of the demo 79.3 kB, and a page after it 71.5 kB, or 121 kB with every card.
- **New choices of 1.9**, in the same list: the theme follows the device, and the words of the pages.
- **Other choices of 1.5** (lock colours, battery low at 20 %, steps of the thermostat), in the same list. Stopping a moving garage door or gate is decided: it works at once ([0016](decisions/0016-stop-without-a-confirmation.md)).
- **The speed test**: which slowed-down tablet we measure on ([PROJECT.md](PROJECT.md), section 5.4). The placeholder is a processor 4 times slower on 1.6 Mbit/s. On a much slower setting (6 times slower, "Slow 3G") the first view took about 3.1 seconds, over the budget of 2.
- **The topics of the repository** on GitHub, a setting. HACS asks for them, and for brand pictures; its check is not a required one.
- **Eight remaining risks** ([threat model](security/threat-model.md), section 8). Nobody accepted them for Wouter. Each one has a plain description and advice.

Other open questions are in [PROJECT.md](PROJECT.md), section 8.

## Next

1. Wouter approved the form of the new Home on 2027-01-01, its lower cards too. Now Fable checks the controls, the remote, the compression and Home together, and they go to main.
2. The Media page ([3.3c](contracts/3.3c-media.md)) works in the demo. Wouter approved its form on 2027-01-02. Fable checked Home, the controls and the remote again: good, nothing blocks. Its findings are repaired (folding when a screen turns and turns back, a press that waits while the thing reports), with tests for what it could not test. Next Fable checks those repairs and the Media page, and then this part goes to main when Wouter agrees.
3. The Energy page ([3.3d](contracts/3.3d-energy.md)) works in the demo since 2027-01-02, from the sketch that Wouter approved. Wouter approved it in the demo that day, and the controls and the remote too ([0061](decisions/0061-the-controls-the-remote-and-energy-are-approved.md)). Energy goes to `main` after the part above, and after a check by Fable of its own.
4. Then the wall tablet at rest ([3.3e](contracts/3.3e-rest.md)). Built on a branch on top of Energy, with its tests. Next: pictures for Wouter and a check by Fable.
5. Three repairs for forced colours from phase 2.

## Not proven yet

- The real companion apps, a real wall tablet and a device with a notch. The apps were only simulated in a browser.
- A thick slider under a real finger, on iOS above all. The tests send touch events to Chromium.
- Any browser near the chosen floor ([0008](decisions/0008-browser-floor.md)). The floor is a target until then.
- The installation on Home Assistant OS, through its terminal or a network share. The rehearsal uses Home Assistant Container on Linux.
- A real screen reader, and real 400 % zoom (320 px wide and 200 % text were tested).
- Whether a webhook that allows GET can be fired by a picture (F14 in the threat model; we assume it can).

## Good to know

- The proof code of 0.1 is on the `proof/*` branches. They are never merged.
- After a fresh clone, run `scripts/install-hooks.sh` to install the private data check.
- `docs/private/` is ignored by git. It is missing from a fresh clone or a new worktree, and it is not backed up by GitHub.
