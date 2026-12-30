# Phase 1: Engine

Status: closed. Started on 2026-12-29. Wouter passed the gate on 2026-12-30, after Fable's last check of 43cc47f: ready, only low findings. What was built is under [What was done](#what-was-done).

Taken from [PROJECT.md](../PROJECT.md), section 6. If the two differ, PROJECT.md wins.

**Goal:** install it, do nothing, and have a beautiful working dashboard.

## Sub-phases and dependencies

| # | Sub-phase | Delivers | Depends on |
|---|---|---|---|
| 1.1 | Card research | Checklist of cards in UI Lovelace Minimalist, Mushroom and Dwains Dashboard Next, plus what users keep asking for. Inspiration only | none |
| 1.2 | Data layer | Reads floors, areas, devices and entities. Sorts them into types. Handles missing areas, groups, hidden and unavailable items | 0.1, 0.5 |
| 1.3 | Card base | Shared behaviour: states, tap, hold, focus, labels, errors, translation | 0.6, 1.2 |
| 1.4 | Cards A | Room tile, lamp, lamp group, switch, blinds, door, window, motion, temperature and humidity | 1.1, 1.3 |
| 1.5 | Cards B | Climate, media, camera, lock, garage door, alarm panel, fan, vacuum, battery, smoke, CO and water leak | 1.1, 1.3 |
| 1.6 | Fallback card | A decent generic card for every type without its own card | 1.3 |
| 1.7 | History pop-up | Lamp and door history, temperature and humidity graph. Averages in the line, real highest and lowest values in the table | 1.3 |
| 1.8 | Layouts | Phone, tablet and desktop, with an override per device | 0.6 |
| 1.9 | Pages | Home, room page, lamps, climate and security. Security shows only security: locks, garage, alarms and outside doors | 1.2, 1.4, 1.5, 1.6, 1.7, 1.8 |
| 1.10 | Hardening | Speed, accessibility, lost connection and large houses | 1.9 |

**In parallel:** 1.1, 1.2 and 1.8. After 1.3: 1.4 to 1.7 at the same time. 1.4 and 1.5 are the heaviest and may need two leads each.

**Lessons from the current dashboard**

- Never show "everything is fine" when a sensor is not reporting.
- An inside door belongs on its room page, not on the security page.
- A longer period can never have a lower peak than a shorter one.

**Done when:** a stranger's test setup gives a good dashboard with no settings, and Fable approves it on all three screen types.

## Security acceptance points

From the [threat model](../security/threat-model.md). Short extra points for the gate:

- The confirmation step cannot be passed by a double tap or key repeat, works only on live data, never on `toggle`, and closes when the state changes (T01).
- The Security page never says "all secure" unless every item is live, and shows the age of each silent device (T15). An alert in an alarm state is never hidden by settings (T33).
- Every link or picture address from data passes one check with exact prefixes, and styles never come from data (T09).

## Gate

Question for Wouter: **Would I be proud to show this?**

The gate opens only after an independent report from Fable and Wouter's explicit approval. Phase 2 does not start before that.

**Passed by Wouter on 2026-12-30.** His answers to three questions are in [0028](../decisions/0028-choices-at-the-gate-of-phase-1.md). Fable's last low findings are repaired or, for a long state text, on the list of [phase 2](phase-2.md).

## What was done

### Wave A

| Sub-phase | State |
|---|---|
| 1.1 Card research | Merged (#73): [research](../research/1.1-cards.md) |
| 1.8 Layouts | Merged (#74): [contract](../contracts/1.8-layouts.md). The panel in Home Assistant uses it from 1.9 on |
| 1.2 Data layer | Merged (#77): [contract](../contracts/1.2-data-layer.md) |
| 1.3 Card base | Merged (#78): [contract](../contracts/1.3-card-base.md) |

Fable reviewed wave A: no blocker. The findings are repaired, each with a test that failed before. Fable checked the last repairs and approved them; the low findings of that check are repaired too (#80).

- Installation (#76): a stop signal or a disk error at any moment ends whole, and the message always says what is on disk (M1).
- 1.2: a watched sensor with text that is not a state, or with no state, is never "fine" (M2); old data is stale at once after a long time hidden (L7); a disposed source sends nothing (L8).
- 1.3: events made by a script cannot confirm (L1), what is sent is what was shown (L2), no cancel by surprise (L3), a hold that ends outside the card (L4), the place of the first tap is required (L5), the lamp message leaves room for the room name (L6).

### Wave B

| Sub-phase | State |
|---|---|
| Live panel test (moved forward from 1.10) | Merged (#79) |
| 1.4 Cards A | Built: lamp, lamp group, switch, cover, door, window, motion, temperature, humidity, and the open points of the room tile. [Contract](../contracts/1.4-1.7-cards.md) |
| 1.5 Cards B | Built: thermostat, media, camera, lock, garage door, gate, alarm panel, fan, vacuum, battery, detectors, and the code field of the confirmation |
| 1.6 Fallback card, 1.7 History | Built: a card for every kind without its own card, and the history of lamps, doors, locks, motion, temperature, humidity and batteries |

- **Live panel test:** in Chromium against a disposable Home Assistant with invented entities, inside `Containers / current`. The panel reaches `live`, follows a change from outside, turns stale when Home Assistant restarts and recovers without a reload. A harmless call arrives, and a lock call without a confirmation is refused and not sent. Group members and history rows of a switch are read as well.
- Fable reviewed the cards (1.4 to 1.7): nothing critical or high. The findings are repaired: old data never reads as closed, locked or clear, on a card and on a room tile (M1); "Sent" ends with a new action or old data (L1); a confirmation closes when its card leaves (L5); a battery is judged on the number it shows (L7), ages and history use the time of Home Assistant (M2), the Cards view draws what is on the screen first and is in the speed test (M3), and the history weighs its averages by time and says where data is missing (M4, L2, L4). Limiting how often a code may be tried is up to Home Assistant or the device (L6).
- Home Assistant sometimes replaces the panel element after a restart, for any custom panel. What a card keeps only in the element can then be lost.

### Sub-phase 1.9: the pages

[Contract](../contracts/1.9-pages.md), decisions [0018](../decisions/0018-form-of-home-and-room.md) (form, vote 3-0) and [0019](../decisions/0019-what-the-security-page-shows.md) (what the Security page shows).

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

### Sub-phase 1.10: hardening

- **Speed:** a page fetches only the cards that it shows, and the files share two files instead of many. In CI every page of the huge house was usable in 1.71 to 1.81 s on its first visit (#90); after that the covers and the Security page got files of their own. The Cards view of the demo now fetches its first cards first too: with the extra code of 1.10 it went over the budget once in the huge house.
- **A broken file** offers only the reload, because asking again gives the same file (F6). The time of Home Assistant is compared with the newest states, and without a time the panel asks less and less often (F4). A date says its year unless it is this year (F8).
- **Look (F10):** the rows of a lamp group have one shape, no "-0", an armed alarm panel is calm, "Measurement" for a sensor without a kind of its own, and a long room name is never cut. Cards in one row are equally high.
- **The home of a stranger:** "Rooms" where there are no floors, no services and places on the page of things without a room, "Not used yet" for a button that nobody pressed, and a room group of a Hue or deCONZ bridge is no extra lamp. A ZHA group has no mark in Home Assistant and still counts as a lamp.
- **Temperature of a room** (vote 2-1, [0020](../decisions/0020-temperature-of-a-room.md)): when the area names no sensor, the tile shows the one thermostat of the room, or else its only sensor when that says 10 to 40 °C.
- **A page that stays open** (vote 3-0, [0021](../decisions/0021-order-on-a-page-left-open.md)): it puts its things in order again after five minutes without a touch.
- **The memory of a stop** belongs to the open panel ([0022](../decisions/0022-memory-of-a-stop.md), F5).
- **An old browser** (T36) gets a message instead of an empty page. Tested only in a new browser with a feature taken away.
- The manifest has an `issue_tracker`.
- **Wouter answered four questions** ([0023](../decisions/0023-floors-and-more-sensors.md)): small floors share a row when they fit, glass break and vibration sensors are on the Security page, the columns on a phone stay as they are, and every door and window counts as an outside one until phase 2.
- **The new look** ([0025](../decisions/0025-the-new-look.md)), chosen by Wouter: the navigation at the bottom of every screen, compact lamp cards with a thick slider and the value as the switch, rows for what only tells something, two columns on the room and Security pages, and a ring around a room in use. It also settles three points of the review: old data is never drawn as lit (L3), the word for humidity no longer wraps under an icon (L8), and the humidity on a tile has a water drop.
- **The review of phase 1 by Fable** had no critical or high findings. Repaired: an old browser gets a message whenever the panel does not start, also when its file is empty, cut off or never answers (M1), and only from our own address (L1). A focus inside a page keeps the order (M2), and just after cards changed places a press does nothing ([0024](../decisions/0024-focus-and-presses-when-cards-move.md)). A file that never answers offers only the reload (L5). A thermostat gets the same range as a sensor, in the unit of Home Assistant, and kelvin says "K" (L4). The presets that Home Assistant defines are translated, and its backup sensors are no longer on the page of things without a room.
- **Fable's check of the new look** (#93 to #95): two medium findings and three small ones, repaired. A sensor for glass break, tampering or safety in alarm looked calm in its row, and the tile of its room said "Off". There is one rule now for the Security page, the tile and the rows ([0026](../decisions/0026-one-rule-for-what-watches.md)), and a test that walks everything the page counts. On old data every tile without a warning is quiet. Seven planted faults that no test noticed are caught now.
- **Three faults found with a fuller invented house**, repaired ([0027](../decisions/0027-lamps-states-and-rooms-without-a-lamp.md)): a light group was counted as one more lamp, the state of a device without a kind of its own was smaller than the word for its kind, and a room without a lamp said "Off".
- **A block at the top of Home** (greeting, summary tiles and "Now") comes in phase 3, decided by Wouter on 2026-12-30: [phase 3](phase-3.md).
