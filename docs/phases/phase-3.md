# Phase 3: Wouter's house

Status: Not started. Blocked by the gate of phase 2.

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

## Gate

Question for Wouter: **Can the old one go?**

The gate opens only after an independent report from Fable and Wouter's explicit approval. Phase 4 does not start before that.
