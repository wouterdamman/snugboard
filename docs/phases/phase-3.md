# Phase 3: Wouter's house

Status: 3.2, the block on top of Home and the controls are built on the branch `phase-3` ([0044](../decisions/0044-phase-3-starts-on-a-branch.md)). The gate of phase 2 is not passed, and nothing of this goes to `main` before it is.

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

- The kept room is an estimate: long names of rows, large text, and rare kinds of things can make the rooms move once ([contract](../contracts/3.2-modules.md)).
- Another room as target of a tap, and more than one condition on a row, are only possible through the settings, not on the screen.
- Media and energy have no page, so their tiles cannot be pressed.
- At 150 and 200 % text the rooms still move once when the block arrives, up to 99 px (the table above).
- The first load is nearly full: 35 bytes are left under the limit. Something has to come out before another module can add to it.
- Not tried with a real screen reader, on real devices or in a real home.

## Gate

Question for Wouter: **Can the old one go?**

The gate opens only after an independent report from Fable and Wouter's explicit approval. Phase 4 does not start before that.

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

So a home without controls pays about 12 ms on a room page, of which the demo itself is a part: 0.5 kB of the questions, and 0.9 kB of the demo. **A room with controls goes over the 25 ms on a first visit**: its card is a file of 7.8 kB, and that is what the file takes on the slow line. The browser keeps it after that.
