# Phase 3: Wouter's house

Status: 3.2 with Home in its new form ([0056](../decisions/0056-home-on-one-screen.md)), the controls and the remote of a TV are built on the branch `phase-3` ([0044](../decisions/0044-phase-3-starts-on-a-branch.md)). Wouter passed the gate of phase 2 on 2027-01-01 ([0055](../decisions/0055-the-gate-of-phase-2.md)). Parts go to `main` one by one, each after Fable checked it, and the first one after Wouter has seen Home.

Taken from [PROJECT.md](../PROJECT.md), section 6. If the two differ, PROJECT.md wins.

**Goal:** prove it with the most demanding user there is.

## Sub-phases and dependencies

| # | Sub-phase | Delivers | Depends on |
|---|---|---|---|
| 3.1 | Inventory | Every page and card of the current dashboard, sorted into: covered, needs a setting, needs a module, or stays private | 1.9 |
| 3.2 | Module system | A safe way to add optional modules, switched on in the gear menu | 2.1 |
| 3.3 | Modules | Optional modules that follow from the inventory. Selection and order decided by Wouter after 3.1 | 3.1, 3.2 |
| 3.4 | Rebuild and side-by-side | His house through settings only. Both dashboards run together for two weeks | 3.3 |
| 3.5 | Switch | Only after Wouter's approval, with a tested way back | 3.4 |

## Speed budget per package

The first load has a limit per file. The pages after it had only the 2 seconds of the whole test, and most of that is used: the slowest page, a room in the huge house, takes 1,832 of 2,000 ms on GitHub. That leaves 168 ms for all of phase 3. So every package gets a part of it before it starts:

| Package | May cost on the slowest page |
|---|---|
| 3.2 Module system, with no module on | 20 ms |
| Each module of 3.3 that is on | 25 ms, and 75 ms for all modules on one page together |
| 3.4 Settings for the rebuild | 25 ms |
| Kept free | 48 ms |

- Measured with `speed.spec.ts`, old against new on the same machine, in turns. The number and the page go into the pull request.
- A module that is off costs nothing: no file and no code in the first load.
- A package that needs more takes something out first, or asks the product owner before it is built.

These numbers are a proposal of the phase owner of phase 2. The owner of phase 3 may divide them in another way within the 168 ms.

## Input for 3.1 and 3.3: a block at the top of Home

Decided by Wouter on 2026-12-30: this comes in phase 3, as modules, and not in phase 1.

- **A greeting** with the date, the weather and a clock.
- **A row of summary tiles:** climate, media, security and energy. Each opens its page.
- **"Now":** a list that shows only what is going on, for example an appliance that runs or is done, a car that charges, rain, or lamps that are on. It is empty when nothing is.

What to know before it is built:

- The modules are optional. In [0018](../decisions/0018-form-of-home-and-room.md) a vote chose no fixed row above the floors. Phase 3 replaces that part with a new decision; the vote itself stays as it is.
- "Now" needs a person to say which sensors take part. Snugboard never guesses that from a name, so it depends on the settings of phase 2.

**Privacy:** facts about the current dashboard, its configuration, exports and screenshots never enter this repository. Treat the current dashboard as read-only reference.

**Done when:** Wouter and his household use Snugboard for two weeks and miss nothing important.

## What was done

**3.2 and the block on top of Home** (2026-12-31, on the branch `phase-3`). [Contract](../contracts/3.2-modules.md), [decision](../decisions/0045-the-block-on-top-of-home.md).

- Three modules: a greeting, a summary and Now. Each is off until somebody turns it on. A person does that with the gear, "Extras"; an agent with the actions ([AGENTS.md](../../AGENTS.md)).
- Threats T58 to T61 in the [threat model](../security/threat-model.md).
- The first load may be 500 bytes larger, 79,800: Home keeps room free for the block, so the rooms do not jump when its file arrives.

How far the first room moves when the block arrives, first visit, slow network, demo house and huge house:

| Width | 100 % text | 120 % | 150 % | 200 % |
|---|---|---|---|---|
| 390 | 0 px | 0 px | 99 px up | 14 px down in English, 70 px in Dutch |
| 820 | 0 px | 0 px | 53 px up | 58 px up |
| 1280 | 0 px | not measured | not measured | 88 px up |

It is one move, and the rooms take no press for 0.8 seconds then. Before this the rooms moved by the whole height of the block, 550 px on a phone.

Speed in the middle of the loads, old and new in turns on one laptop with the slowed-down browser:

| Page | Old | New |
|---|---|---|
| Room, huge house, 15 loads | 1,817 ms | 1,838 ms, and 1,831 ms without the settings that only the demo has |
| Home, default house, 9 loads, before the room was kept free | 1,157 ms | 1,164 ms, with all modules 1,166 ms |
| Home, huge house, the same | 1,215 ms | 1,223 ms, with all modules 1,221 ms |
| Security, huge house, 17 loads, the same | 1,786 ms | 1,798 ms |

Where the 21 ms of the room page come from: every page pays for the first load, and that is 1.8 kB more for Home with a module (about 9 ms). The invented settings of the demo are 1 kB (about 7 ms measured) and are not in the product. The rest is one more small file: the texts of states are in a file of their own now, because the block uses them too.

After the check by Fable the pages of the huge house were compared again, 15 loads each, in turns on one laptop, against `main` (96d7f0c). In the middle, and between brackets the fastest and the slowest:

| Page | `main` | Before the repairs (9ec2e64) | Now |
|---|---|---|---|
| Lamps | 1,733 (1,720 to 1,750) | 1,748 (1,740 to 1,767) | 1,740 (1,724 to 1,762) |
| Room | 1,818 (1,811 to 1,837) | 1,840 (1,821 to 1,848) | 1,832 (1,823 to 1,840) |
| Security | 1,785 (1,770 to 1,797) | 1,804 (1,785 to 1,820) | 1,792 (1,779 to 1,810) |

So the cost is real: 15 to 22 ms before, and 7 to 14 ms now, within the 20 ms. The same commit against itself differs 1 to 7 ms. The invented settings of the demo have a file of their own now, which only a visit with modules fetches. A page fetches 282,256 bytes in 19 files; on `main` 279,799 in 18.

Known limits:

- The kept room is an estimate: large text and rare kinds of things can make the rooms move once ([contract](../contracts/3.2-modules.md)).
- Another room as target of a tap, and more than one condition on a row, are only possible through the settings, not on the screen.
- Media and energy have no page, so their tiles cannot be pressed.
- At 150 and 200 % text the rooms still move once on a phone when the block arrives (the newer table below).
- The first load is nearly full: 35 bytes are left under the limit. Something has to come out before another module can add to it.
- Not tried with a real screen reader, on real devices or in a real home.

**3.3a, controls** (2027-01-01, on the branch `phase-3`). Wouter chose the modules of 3.3 and their order ([0047](../decisions/0047-the-modules-of-phase-3.md)). [Contract](../contracts/3.3a-controls.md), [form](../decisions/0048-the-form-of-the-controls.md).

- Helpers, scenes, scripts, buttons, numbers, choices and automations that somebody chose, in a room and in a row on Home. Left out: dates, times and texts.
- A script, scene, button and automation always ask first, until an administrator says for that one thing that it need not.
- Threats T62 to T64. T02 got smaller: only a plain switch still works with one tap when it opens a door.
- The rules for the data of a call left the first load, which is 1.4 kB smaller (78,378 of 79,800 bytes).

Speed, in the middle of 7 to 9 loads in turns on one laptop, before (a3efa5a) and after:

| Page | Before | After |
|---|---|---|
| Room, huge house, no control | 1,835 ms | 1,847 ms |
| Home, huge house, no module | 1,213 ms | 1,212 ms |
| Home, huge house, the other modules | 1,377 ms | 1,372 ms |
| Room, default house, with ten controls | none | about 50 ms more than without |

So a home without controls pays about 12 ms on a room page, of which the demo itself is a part: 0.5 kB of the questions, and 0.9 kB of the demo. **A room with controls goes over the 25 ms on a first visit**: its card is a file of 7.8 kB, and that is what the file takes on the slow line. The product owner accepted this on 2027-01-01, because only somebody who chose controls pays it. The condition then: the slowest page with controls under 1,920 ms in the middle of the loads on GitHub. It did not hold: see "The speed of a room with controls" below. **A room where nobody chose a control is 12 to 18 ms slower than before the controls, and the cause is not found.** Excluded, by measuring: the time of the processor (158 and 159 ms), and the bytes that arrive before the room is drawn (0.4 kB more, about 2 ms; the demo itself is 0.9 kB of what grew). The file with the questions and the rules for data comes after the page is drawn. What is left is how the build divides the code over files: the first files end 8 ms later with fewer bytes, the rest 7 ms. That is a suspicion and was not shown. The product owner decided to leave it there: the page stays under 2 seconds.

**The new form of Home** (2027-01-01, on the branch `phase-3`). Wouter chose it from a sketch ([0049](../decisions/0049-the-new-form-of-home.md)). [Contract](../contracts/3.2-modules.md), sections 3 to 7.

- The greeting is the title, two columns from 900 px, tiles as equal cards, signs in Now, and two rooms beside each other on a phone for every home.
- A row of Now can have a sign of its own, from a list of sixteen.
- An alarm stands straight under the title. The line of what needs attention is on the first screen of a phone of 390 by 844, also at 200 %.

How far the first room moves when the file of the block arrives late, demo house and huge house, English and Dutch:

| Width | 85 % | 100 % | 120 % | 150 % | 200 % |
|---|---|---|---|---|---|
| 390 | 5 px | 3 px | 2 px, 85 px up in the huge house in English | 50 px up, 26 px down | 13 px up to 122 px down |
| 820 | 0 px | 1 px | 2 px | 7 px | 15 px |
| 1280 | 0 px | 0 px | 0 px | 7 px | 15 px |

Speed, in the middle of 7 to 9 loads in turns on one laptop, before (694ca5f) and after:

| Page, first visit | Before | After |
|---|---|---|
| Home, huge house, no module | 1,217 ms | 1,209 ms |
| Room, huge house | 1,891 ms | 1,886 ms |
| Home, huge house, with the modules | 1,355 ms | 1,565 ms |
| Home, demo house, with the modules | 1,295 ms | 1,531 ms |

**The exception:** Home with modules is 210 to 235 ms slower on a first visit, over the 75 ms for all modules. The product owner accepted this on 2027-01-01. The reason: it is only the first visit on a slow line, it stays well under 2 seconds, a home without modules pays nothing, and the registration of the panel is a sensitive place to make more complex. The title, the line of what needs attention and the loading bars do not wait; the rooms do, because their place depends on one small file. The conditions:

- A repeat visit costs at most 75 ms. It costs 19 ms (105 ms without modules, 124 with), since a browser may keep our files ([0050](../decisions/0050-a-browser-may-keep-our-files.md)). Before that it was 161 ms more than the old form when the browser asked again. Measured with a server of our own that sends the same headers, not on a real Home Assistant.
- Home with modules stays under 1,500 ms in the middle of the loads on GitHub. The speed test fails above that. It was 1,800 until the new form was measured there on 2027-01-01: 1,221 ms in the house "default" and 1,272 ms in "huge".

**A correction to these numbers:** the demo keeps the settings with modules, and those with controls, in a file of its own, and asked for it when its page ran: one trip of about 165 ms that no real home has. It is in both columns of the last two rows of the table, so the difference between the forms is right and the times are too high. Since then the speed test asks for that file at the start. Measured that way on one laptop (the middle of three loads):

| Page, first visit | Without | With | Costs |
|---|---|---|---|
| Home, demo house, all modules | 1,101 ms | 1,359 ms | 258 ms |
| Home, huge house, all modules | 1,141 ms | 1,386 ms | 245 ms |
| A room with ten controls that somebody chose | 1,764 ms | 1,847 ms | 83 ms, with nine more cards on the screen |

The controls were accepted at about 50 ms; with ten of them it is 83 now. The condition of 1,920 ms on GitHub did not hold: see below.

**3.3b, the remote of a TV** (2027-01-01, on the branch `phase-3`). [Contract](../contracts/3.3b-remote.md), form by a vote ([0051](../decisions/0051-the-form-of-the-tv-remote.md)).

- A page with arrows, OK, back, home, volume, mute, power, and the sources or apps that the TV lists. It opens from the card of a TV that somebody chose under Extras.
- It knows seven integrations: Android TV Remote, Apple TV, LG webOS, Philips, Roku, Samsung and Sony Bravia. The names of the keys come from the documentation of Home Assistant. **Nobody tried them on a real TV yet.**
- Speed: nothing on Home and in a room, except for one button on the card of that TV. The page is 17.5 kB, fetched when it opens. The camera and the vacuum cleaner have a file of their own now, so a room with only a media player waits for 3.6 kB less: measured locally, the button costs such a room nothing (1,792 ms with it, 1,800 before). The first load did not get a higher limit: the address of the page cost about 0.6 kB, and the list of files in the panel got that much shorter.
- The choice of a control is an element of its own now, `<snugboard-choice>`, which the remote has too.

**3.3c, the page Media** (2027-01-01, on the branch `phase-3`). [Contract](../contracts/3.3c-media.md), form chosen by Wouter ([0056](../decisions/0056-home-on-one-screen.md)).

- One card for speakers that play together, with a slider for the whole group and a list to let others play along. Small cards for the others, and a row with the TVs, the remote, Radio and "Pause all".
- The speaker among the controls of Home has the slider of its group too.
- **Nobody tried it with real speakers yet.** How late and how rounded they report is a guess (5 seconds and 3 percent), in one place in the code: `TRIAL` in `modules/group-volume.ts`.
- Which sources are radio is a choice of a person. That was filled in by the phase owner and is easy to undo: without the setting there is no button.

**3.3d, the page Energy** (2027-01-02, on the branch `phase-3`). [Contract](../contracts/3.3d-energy.md), form chosen by Wouter ([0058](../decisions/0058-the-energy-page.md)).

- Now, today, the last 24 hours, the home battery, the charger and the devices that use the most. What a home does not have is not there. It reads the energy settings of Home Assistant, and a person adds what is missing under Extras. There each meter says in words which way it counts.
- "House" is without the car when the power of the charger is known. When Home Assistant keeps no history of the charger, the line of the day is called "House with the car".
- On a phone Lamps leaves the bar when all six pages are there, and has a line on Home ([0059](../decisions/0059-lamps-leaves-the-bar-on-a-phone.md)).
- The page with what only it has is 32 kB, more than the 25 kB that the contract aimed at. With the card of a control and the texts of states, which Home has already when it has controls, it is 60 kB. It is fetched when the page opens.
- The first load went up by 143 bytes, after 0.6 kB went out of it: the lines of Home that few homes have came in a file of their own, and reading the answer of a history moved to the file of the history.
- **Nobody tried it with a real meter, battery or charger yet.** The three questions to Home Assistant are tested against a real Home Assistant in CI, as a user who is no administrator.

**The speed of Energy** (2027-01-02). As the first page of a visit, on one laptop with the slowed-down browser: its numbers after 1,199 ms in the middle of three loads, and the line of the day right after them. (It said 1,484 here, and 1,525 on GitHub, because the test waited from outside the page, which looks at ever longer moments. It now looks in the page at every frame, as the other speed tests do. The slider of a group on Home was measured in the same wrong way: 1,482 ms and not 1,980.) The limit is 1,500 ms, as for the other pages with extras. The first measurement was 1,947 ms. Two trips of that were of the demo only. One was ours: the file that asks Home Assistant for the meters came after the page, and now comes with it.

**3.3e, the wall tablet at rest** (2027-01-02, on a branch of its own). [Contract](../contracts/3.3e-rest.md), form chosen by Wouter ([0060](../decisions/0060-the-wall-tablet-at-rest.md)).

- A device on which somebody turned it on shows a clock after a while without a touch, and at night only the time. An alarm comes at once over everything.
- On every other device it costs one look in the storage, after the first drawing, and no timer.
- **Nobody tried it on a real tablet yet.** What a browser cannot do (brightness, keeping the screen on) stands in the [documentation](../settings.md#a-tablet-on-the-wall), with what can.

**Three repairs from phase 2** (2027-01-01). With the colours of the system (forced colours, a contrast theme of Windows) the current page in the bar, a pressed button on a card and the filled part of a slider can be seen. Tested with the forced colours of Chromium, not on Windows.

**The speed of a room with controls.** On GitHub the room with ten controls took 1,950 ms in the middle (1,921 to 2,021), **over the 1,920 that the product owner had set**, and 117 ms after the same room without them. Nearly all of it is the slow line: about 12 kB more. On 2027-01-01 the product owner gave this page the general budget of 2,000 ms, not more. In return the files travel compressed ([0054](../decisions/0054-compressed-files.md)), which gives far more than taking a few kB out of signs and styles. When GitHub confirms the gain, the limit of this page becomes 1,600 ms.

It did, in the run of 2027-01-01 on 50d473c (the middle of three loads on the machine of GitHub): **1,196 ms** instead of 1,950 to 2,070, so the limit became 1,600, and 1,500 after the new Home (1,215 ms). The other pages in the same run:

| First visit | Demo house | Huge house |
|---|---|---|
| Home, no module | 726 ms | 860 ms |
| Home with every module, the form of 0049 | 928 ms | 1,016 ms |
| The Cards view | 873 ms | 1,074 ms |
| A room | 1,120 ms | 1,167 ms |
| Lamps | 1,024 ms | 1,181 ms |
| Climate | 1,042 ms | 1,139 ms |
| Security | 1,056 ms | 1,178 ms |

**Home on one screen** (2027-01-01, on the branch `phase-3`). Wouter chose it from a second sketch ([0056](../decisions/0056-home-on-one-screen.md)). [Contract](../contracts/3.2-modules.md). It takes the place of the form above, which was never on `main`.

- Three columns on a wide screen, tabs for the floors on a narrower one, three rooms beside each other on a phone. What does not fit folds under a heading, the controls first. Warnings never fold.
- The module Summary is gone. The controls can hold a thermostat, a media player, blinds, a garage door and a plug too, and a line for all lamps off.
- A new invented house in the demo, "family" (`?house=family`), with sixteen rooms on three floors and Dutch names.
- The first load did not get a higher limit: the greeting went out of it.
- Speed, measured on one laptop: Home with every module 1,146 ms in the demo house and 1,161 in the huge one, and a home without a module 644 and 693 ms. The rooms are in the file of the modules now, so they come about 0.2 seconds later than in the form before, in one go with the rest.
- Not built yet: the volume of a group of speakers, and Media in the bar. Both come with the Media page.

## Gate

Question for Wouter: **Can the old one go?**

The gate opens only after an independent report from Fable and Wouter's explicit approval. Phase 4 does not start before that.
