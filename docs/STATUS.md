# Status

Last updated: 2026-12-30

## Current phase

Phase 1. Wave A is merged: card research (1.1), data layer (1.2), layouts (1.8) and the card base (1.3). Wave B is merged too: the test of the panel in a real Home Assistant, cards A (1.4), cards B (1.5), the fallback card (1.6) and the history pop-up (1.7). The pages (1.9) and hardening (1.10) are merged: the panel in Home Assistant is a dashboard now. See [phase 1](phases/phase-1.md). Fable reviewed 1.10 and the whole phase, and then the repairs, the shared floors and the new look (#93 to #95): nothing critical or high. The findings of that last check are repaired ([0026](decisions/0026-one-rule-for-what-watches.md)).

The repository is public since 2026-12-29 ([0015](decisions/0015-public-during-development.md)). It is not a launch: there is no release and no announcement.

**The gate of phase 0 is passed provisionally by the product owner, not by Wouter** ([0012](decisions/0012-night-run-without-waiting.md)). Fable reviewed e259f9c, the repairs were merged in #70 and #71, and Fable checked 0ec7ecb again: no open security issue. Wouter judges the gate himself in the morning.

| Step | State |
|---|---|
| 1. Project files | Done |
| 2. Plan for phase 0 | Approved by Wouter on 2026-12-28 |
| 3. Phase 0, wave 1 | 0.1 and 0.2 are done. Results in decisions [0005 to 0011](decisions/) and the [contract](contracts/0.1-interfaces.md) |
| 4. Phase 0, wave 2 | Done: 0.3, 0.4, 0.5 and 0.6 |
| 5. Phase 0, wave 3 | Done: 0.7 and 0.8 |
| 6. Fable's review of phase 0 | Done on commit e259f9c. Tests and reproductions are on the branch `review/phase-0` |
| 7. Repairs after the review | Done (#70, #71). Fable checked them again on 0ec7ecb |
| 8. Wouter's gate | The look is approved ([0013](decisions/0013-look-tap-and-shutters.md)). Passed provisionally by the product owner. Waits for Wouter's own judgement |
| 9. Phase 1, wave A | Merged, see below. The small repairs from Fable's second check are merged (#72) |

## Finished in wave 2

- 0.3 Threat model: [threat model](security/threat-model.md). An independent reviewer attacked it and all 37 findings are processed. Eight risks wait for Wouter.
- 0.4 Pipeline: checks, browser tests, container tests, the release package, scans for secrets, dependencies, workflows, licences and lock files, hassfest, and a monthly run on the Home Assistant beta. The HACS validation could not run while the repository was private. It runs now and fails on two points: the repository has no topics, and the brand pictures are missing. It is not a required check. Topics are a setting of the repository, so they wait for Wouter.
- 0.5 Demo house: five houses, four networks and the demo page (`pnpm demo`). A tap on a room tile opens the room page, and a separate lamp button switches the lights.
- 0.6 Design system: the [design guide](design-guide.md) and a sample room tile.

## Finished in wave 3

- 0.7 Installation route: [the guide](install-private.md), the script `scripts/install-private.py`, and a rehearsal in a throwaway Home Assistant (check `Containers / rehearsal`): install, upgrade, roll back and remove, with the existing dashboards unchanged after every step. Nobody has followed the guide without help yet; that is part of Fable's review. Nothing was installed in the real home.
- 0.8 Integration: one colour of the tile changed on a branch (#65, closed), all checks were green, and `pnpm demo:pr 65` opened the demo house that CI built.

## Repairs after Fable's review

- Room tile and speed (#70): the lamp button when a light fails, answers slowly or the data is old, the names for screen readers, numbers from Home Assistant, the check for a deliberate step, and a slowed-down speed test on every pull request.
- Installation and checks: the [guide](install-private.md) works from an empty folder and names a checksum that exists for every commit on `main`, the rehearsal waits until Home Assistant has fully started and saved its own dashboards, and a change to a document that a test reads runs that test.
- For later: the findings about the settings are in [phase 2](phases/phase-2.md), two points before going public in [phase 4](phases/phase-4.md).

## Repairs after Fable's second check

- The word "Check sensor" is readable in full at every tile width from 150 px up, in both languages and all themes (N1).
- The lamp button: no call to a light that is unavailable, at most 20 seconds busy, no more calls for the old room when the tile gets another one, "No answer" in place of "failed" when nobody knows, and a message that goes away (N2, N3, N6).
- Service data must be a plain object with valid values (N4).
- The install script: no empty folder after an interruption, and it says so when `custom_components` is empty after a removal (N5, N7).

## Phase 1, wave A

| Sub-phase | State |
|---|---|
| 1.1 Card research | Merged (#73): [research](research/1.1-cards.md) |
| 1.8 Layouts | Merged (#74): [contract](contracts/1.8-layouts.md). The panel in Home Assistant uses it from 1.9 on |
| 1.2 Data layer | Merged (#77): [contract](contracts/1.2-data-layer.md) |
| 1.3 Card base | Merged (#78): [contract](contracts/1.3-card-base.md) |

Fable reviewed wave A: no blocker. The findings are repaired, each with a test that failed before. Fable checked the last repairs and approved them; the low findings of that check are repaired too (#80).

- Installation (#76): a stop signal or a disk error at any moment ends whole, and the message always says what is on disk (M1).
- 1.2: a watched sensor with text that is not a state, or with no state, is never "fine" (M2); old data is stale at once after a long time hidden (L7); a disposed source sends nothing (L8).
- 1.3: events made by a script cannot confirm (L1), what is sent is what was shown (L2), no cancel by surprise (L3), a hold that ends outside the card (L4), the place of the first tap is required (L5), the lamp message leaves room for the room name (L6).

## Phase 1, wave B

| Sub-phase | State |
|---|---|
| Live panel test (moved forward from 1.10) | Merged (#79) |
| 1.4 Cards A | Built: lamp, lamp group, switch, cover, door, window, motion, temperature, humidity, and the open points of the room tile. [Contract](contracts/1.4-1.7-cards.md) |
| 1.5 Cards B | Built: thermostat, media, camera, lock, garage door, gate, alarm panel, fan, vacuum, battery, detectors, and the code field of the confirmation |
| 1.6 Fallback card, 1.7 History | Built: a card for every kind without its own card, and the history of lamps, doors, locks, motion, temperature, humidity and batteries |

- **Live panel test:** in Chromium against a disposable Home Assistant with invented entities, inside `Containers / current`. The panel reaches `live`, follows a change from outside, turns stale when Home Assistant restarts and recovers without a reload. A harmless call arrives, and a lock call without a confirmation is refused and not sent. Group members and history rows of a switch are read as well.
- Fable reviewed the cards (1.4 to 1.7): nothing critical or high. The findings are repaired: old data never reads as closed, locked or clear, on a card and on a room tile (M1); "Sent" ends with a new action or old data (L1); a confirmation closes when its card leaves (L5); a battery is judged on the number it shows (L7), ages and history use the time of Home Assistant (M2), the Cards view draws what is on the screen first and is in the speed test (M3), and the history weighs its averages by time and says where data is missing (M4, L2, L4). Limiting how often a code may be tried is up to Home Assistant or the device (L6).
- Home Assistant sometimes replaces the panel element after a restart, for any custom panel. What a card keeps only in the element can then be lost.

## Phase 1, sub-phase 1.9: the pages

[Contract](contracts/1.9-pages.md), decisions [0018](decisions/0018-form-of-home-and-room.md) (form, vote 3-0) and [0019](decisions/0019-what-the-security-page-shows.md) (what the Security page shows).

- **Install, do nothing, have a dashboard.** The panel in Home Assistant shows the home, a page per room, lamps, climate and security, with the real data and without a setting. The demo is the same shell with invented houses.
- **Addresses:** every page has its own, so back, forward, reload and a link work, also after Home Assistant replaced the panel element. An address that does not exist says so.
- **Security:** everything of which we cannot tell that it is harmless is shown. It never says that all is calm unless every item is live and reports.
- **Files that do not arrive (L3):** missing, empty, hanging or outdated files say so with a way on. The home and its alarm line do not need them. When another copy took the name of the panel, a message says so (T29).
- **Live test (L8):** the pages in the real frontend, a confirmed lock call through the card with an invented code, a wrong code that changes nothing, and the history of a number from the real recorder.
- **Speed:** every page is in the speed test as the first page of a visit, in the default and the huge house. The first visit to a page other than the home takes the longest, because the cards come after the first load. Hardening (1.10) can look at that.

Fable's findings on 1.9 that are repaired first, each with a test that failed before:

- On a phone the navigation could cover the control that has the focus on Lamps, Climate and Security (F1).
- On old data a siren, a valve, a tamper or safety sensor and a cover without a class still said "Off" or "Closed". The cards and the Security page now use one rule (F2).
- Tests for the line on the home, the sign in the navigation and four other places where a planted mistake was not noticed (F3, F9).

Not proved: a real screen reader, real 400 % zoom (320 px wide and 200 % text were tested), the companion apps and an old browser.

## Phase 1, sub-phase 1.10: hardening

- **Speed:** a page fetches only the cards that it shows, and the files share two files instead of many. In CI every page of the huge house was usable in 1.71 to 1.81 s on its first visit (#90); after that the covers and the Security page got files of their own. The Cards view of the demo now fetches its first cards first too: with the extra code of 1.10 it went over the budget once in the huge house.
- **A broken file** offers only the reload, because asking again gives the same file (F6). The time of Home Assistant is compared with the newest states, and without a time the panel asks less and less often (F4). A date says its year unless it is this year (F8).
- **Look (F10):** the rows of a lamp group have one shape, no "-0", an armed alarm panel is calm, "Measurement" for a sensor without a kind of its own, and a long room name is never cut. Cards in one row are equally high.
- **The home of a stranger:** "Rooms" where there are no floors, no services and places on the page of things without a room, "Not used yet" for a button that nobody pressed, and a room group of a Hue or deCONZ bridge is no extra lamp. A ZHA group has no mark in Home Assistant and still counts as a lamp.
- **Temperature of a room** (vote 2-1, [0020](decisions/0020-temperature-of-a-room.md)): when the area names no sensor, the tile shows the one thermostat of the room, or else its only sensor when that says 10 to 40 °C.
- **A page that stays open** (vote 3-0, [0021](decisions/0021-order-on-a-page-left-open.md)): it puts its things in order again after five minutes without a touch.
- **The memory of a stop** belongs to the open panel ([0022](decisions/0022-memory-of-a-stop.md), F5).
- **An old browser** (T36) gets a message instead of an empty page. Tested only in a new browser with a feature taken away.
- The manifest has an `issue_tracker`.
- **Wouter answered four questions** ([0023](decisions/0023-floors-and-more-sensors.md)): small floors share a row when they fit, glass break and vibration sensors are on the Security page, the columns on a phone stay as they are, and every door and window counts as an outside one until phase 2.
- **The new look** ([0025](decisions/0025-the-new-look.md)), chosen by Wouter: the navigation at the bottom of every screen, compact lamp cards with a thick slider and the value as the switch, rows for what only tells something, two columns on the room and Security pages, and a ring around a room in use. It also settles three points of the review: old data is never drawn as lit (L3), the word for humidity no longer wraps under an icon (L8), and the humidity on a tile has a water drop.
- **The review of phase 1 by Fable** had no critical or high findings. Repaired: an old browser gets a message whenever the panel does not start, also when its file is empty, cut off or never answers (M1), and only from our own address (L1). A focus inside a page keeps the order (M2), and just after cards changed places a press does nothing ([0024](decisions/0024-focus-and-presses-when-cards-move.md)). A file that never answers offers only the reload (L5). A thermostat gets the same range as a sensor, in the unit of Home Assistant, and kelvin says "K" (L4). The presets that Home Assistant defines are translated, and its backup sensors are no longer on the page of things without a room.
- **Fable's check of the new look** (#93 to #95): two medium findings and three small ones, repaired. A sensor for glass break, tampering or safety in alarm looked calm in its row, and the tile of its room said "Off". There is one rule now for the Security page, the tile and the rows ([0026](decisions/0026-one-rule-for-what-watches.md)), and a test that walks everything the page counts. On old data every tile without a warning is quiet. Seven planted faults that no test noticed are caught now.
- **Three faults found with a fuller invented house**, repaired ([0027](decisions/0027-lamps-states-and-rooms-without-a-lamp.md)): a light group was counted as one more lamp, the state of a device without a kind of its own was smaller than the word for its kind, and a room without a lamp said "Off".
- **A block at the top of Home** (greeting, summary tiles and "Now") comes in phase 3, decided by Wouter on 2026-12-30: [phase 3](phases/phase-3.md).

## Blocked

- Nothing. GitHub Actions works again: the checks are free for a public repository. Both supported versions of Home Assistant are tested every Monday ([0014](decisions/0014-weekly-version-matrix.md)); a pull request is tested on the current one.
- Branch protection is active (ruleset "Protect main") with nine required checks, and `v*` tags cannot be moved or deleted (ruleset "Protect version tags"), listed in [CONTRIBUTING.md](../CONTRIBUTING.md).

## Questions for Wouter

The work continues without waiting ([0012](decisions/0012-night-run-without-waiting.md)). Wouter already judged the look, the tap on a room tile and the roller shutters ([0013](decisions/0013-look-tap-and-shutters.md)). Still open for him:

- **The gate of phase 0**: does the demo look like your dashboard, and may phase 1 continue? The product owner passed it for one night only.
- **Choices of taste** in the [design guide](design-guide.md), under "Placeholders, Wouter decides". Each one says how to undo it.
- **New choices of phase 1** that are easy to undo, in the same list: the words and the 0.8 second wait of the confirmation dialog, and "Check sensor" as the Dutch text too.
- **New choices of the cards** (1.4), in the same list: the room tile asks for attention for an open garage door or gate, "Old data" has an icon there, and a card that does not report shows no control and how long it has been silent.
- **The new form of the cards**: thermostat and media player take two columns ([0017](decisions/0017-thermostat-and-media-cards.md), vote 3-0). "Last changed" stands only on doors, windows, garage doors, gates, motion and locks, and after a day on detectors, the alarm panel, temperature and humidity. On old data a calm lock, door or detector says "Not known" with the last known state under it, and the room tile does the same: that is a safety rule, the words are a placeholder.
- **The size limits** are placeholders. The first load of the panel may be 113.5 kB, our own code in the first load of the demo 77.5 kB, and a page after it 81.5 kB, or 126 kB with every card. The last one was raised for the new look ([0025](decisions/0025-the-new-look.md)).
- **New choices of 1.9**, in the same list: the theme follows the device, and the words of the pages.
- **Other choices of 1.5** (lock colours, battery low at 20 %, steps of the thermostat), in the same list. Stopping a moving garage door or gate is decided: it works at once ([0016](decisions/0016-stop-without-a-confirmation.md)).
- **The speed test**: which slowed-down tablet we measure on ([PROJECT.md](PROJECT.md), section 5.4). The placeholder is a processor 4 times slower on 1.6 Mbit/s. On a much slower setting (6 times slower, "Slow 3G") the first view took about 3.1 seconds, over the budget of 2.
- **Eight remaining risks** ([threat model](security/threat-model.md), section 8). Nobody accepted them for Wouter. Each one has a plain description and advice.

Open questions that do not block phase 0 are in [PROJECT.md](PROJECT.md), section 8.

## Next

1. Fable checks the last repairs ([0026](decisions/0026-one-rule-for-what-watches.md)), and then comes Wouter's gate of phase 1.

## Not proven yet

- The real companion apps, a real wall tablet and a device with a notch. The apps were only simulated in a browser.
- A thick slider under a real finger, on iOS above all. The tests send touch events to Chromium.
- Any browser near the chosen floor ([0008](decisions/0008-browser-floor.md)). The floor is a target until then.
- The installation on Home Assistant OS, through its terminal or a network share. The rehearsal uses Home Assistant Container on Linux.
- Whether a webhook that allows GET can be fired by a picture (F14 in the threat model; we assume it can).

## Good to know

- The proof code of 0.1 is on the `proof/*` branches. They are never merged.
- After a fresh clone, run `scripts/install-hooks.sh` to install the private data check.
- `docs/private/` is ignored by git. It is missing from a fresh clone or a new worktree, and it is not backed up by GitHub.
