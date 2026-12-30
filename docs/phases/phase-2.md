# Phase 2: Edit mode

Status: started on 2026-12-30. Wouter passed the gate of phase 1 that day. 2.1 is built and waits for Fable's check. 2.2 to 2.7 have a plan below and wait for the product owner.

Taken from [PROJECT.md](../PROJECT.md), section 6. If the two differ, PROJECT.md wins.

**Goal:** make it yours, by hand or through an AI.

## Sub-phases and dependencies

| # | Sub-phase | Delivers | Depends on |
|---|---|---|---|
| 2.1 | Settings layers | The three layers, schema, validation, permissions, versions, migration and reset. **Build this first** | 0.1, 1.2 |
| 2.2 | Setup | House setup and personal setup, as in section 3.4 | 2.1 |
| 2.3 | Gear menu | Themes, a few ready-made colour schemes plus free colour choice, functions on and off, accessibility | 2.1, 0.6 |
| 2.4 | Pencil on Home | Tiles shake, drag to reorder, hide and show, Done and Cancel. Buttons as an alternative to dragging | 2.1, 1.9 |
| 2.5 | Pencil per room | Choose what a room shows, what makes it light up, and add, hide or rename items | 2.1, 1.9 |
| 2.6 | AI configuration | Documented format, check command, `AGENTS.md` for installing and configuring, and when to ask the user | 2.1 |
| 2.7 | Export and import | Backup and moving to another installation. Warns about, and can leave out, personal names | 2.1 |

**In parallel:** everything after 2.1, in the order of the plan below.

**Safeguards:** nothing is saved before Done. Colours chosen freely get a contrast warning. Imported settings are treated as hostile input.

**Done when:** a person reorders rooms without instructions, and a fresh AI agent completes the same change using only the repository's documentation.

## Found by Fable in phase 0, to repair in 2.1

Each one gets a test that fails before the repair. All six are repaired in 2.1: [contract](../contracts/2.1-settings.md), cases in `tests/container/inside/settings_cases.py`.

- **M5:** an open subscription to the settings goes silent after the integration is reloaded. The page keeps showing old settings until it is loaded again (`websocket_api.py`, `store.py`).
- **L1:** a settings file that is valid JSON with the wrong shape stops the whole integration from starting (`store.py`).
- **L2:** the personal layer of a deleted user stays in the settings file.
- **L3:** an unknown key is repeated in the error message as it came in, line breaks included, so it can fake a line in the log (`validation.py`, `services.py`).
- **L4:** the validate command has no limit on the size of what it checks.
- **L5:** the subscription of a normal user fires when another user saves a personal layer. It shows that something was saved, not what.

## What 2.1 gives the rest

- One format with a place for everything that 2.2 to 2.7 store, and `not_applied` for what is stored but not used yet ([docs/settings.md](../settings.md)).
- One way in for every save, with revisions, limits and errors that name the place.
- `mergeSettings` and `withSettings`: a preview is the same page with a draft, and nothing is sent before Done.
- Safety settings apart from the layers ([0029](../decisions/0029-safety-settings-apart.md)).
- Used already: the order of rooms and hidden rooms.

## Plan for 2.2 to 2.7

A proposal of the phase owner. The product owner decides.

### Order

| Step | At the same time | Why |
|---|---|---|
| 1 | **2.3a** the base for editing. **2.6a** the check command | Everything that saves from a screen needs 2.3a. 2.6a is only the integration |
| 2 | **2.3b** the gear menu. **2.4** the pencil on Home. **2.7a** export and import in the integration | Files of their own once 2.3a is there |
| 3 | **2.5a** the pencil per room. **2.5b** the safety settings. **2.2** setup | 2.5a uses the drag and the bar of 2.4. 2.2 asks questions that 2.3b and 2.5b can store |
| 4 | **2.6b** `AGENTS.md`, tried by a fresh agent. **2.7b** the screens of export and import | They describe and use what is finished |

At most three leads at the same time. Every step ends on main before the next one starts. Fable checks after step 2 and after step 4.

### Work packages

New screens live in `frontend/src/edit/`, a file on demand that nobody downloads who does not edit.

| Package | Delivers | Its files |
|---|---|---|
| **2.3a** Base | Saving from the panel: read, draft, save with the revision, ask again at once, and clear words for `conflict`, `read_only` and a panel that is too old (T32). The draft lives outside the page element, because Home Assistant can build that again (0031). Loading the edit file on demand. The things of a page keep their element when the order changes, so a finger or the keyboard stays on the same room | `home/ha/ask-settings.ts`, `socket.ts`, `edit/draft.ts`, `edit/save.ts`, `app/edit.ts`, `pages/home-page.ts` (the list of tiles), words `i18n/*-edit.ts` |
| **2.3b** Gear menu | Themes, ready-made colour schemes, a free colour with a contrast warning, text size, contrast, extra labels, less movement, screen type, reset per layer, and the state of the settings file (`problem`) | `edit/gear*.ts`, `design/` (scheme from settings), `app/shell.ts` (the button and the theme) |
| **2.4** Pencil on Home | Shaking tiles that stand still when less movement is asked, drag, buttons as an alternative, hide and show with the words of T13, Done and Cancel, "for me" or "for everybody" | `edit/home*.ts`, `edit/drag.ts` |
| **2.5a** Pencil per room | Order, names, hidden things, things from elsewhere, and what makes a room light up | `edit/room*.ts`, `data/model.ts`, `data/room-reading.ts`, `cards/room-state.ts` |
| **2.5b** Safety | Which doors are inside, sensors off the Security page, things that always ask first, sensors that must exist, after how long a state is old. A change that makes the house less safe shows the list and asks | `edit/safety*.ts`, `data/security.ts`, `home/deliberate.ts`, `home/ha/source.ts`, `demo/source.ts` |
| **2.2** Setup | House setup for the administrator (language, rooms, theme, and T02: does a switch or button open a door or gate?), personal setup at the first visit (needs, not conditions). Both can be skipped and done again | `edit/setup*.ts`, `config_flow.py`, `__init__.py` |
| **2.6a** Check command | `validate` warns about an id that does not exist, and an administrator can write the layer of another user (T50) | `services.py`, `saving.py`, `services.yaml`, tests |
| **2.6b** For agents | `AGENTS.md` and `docs/settings.md` with examples for every key, when to ask, and a trial: a fresh agent does the "done when" with only our documents | `AGENTS.md`, `docs/settings.md` |
| **2.7a** Export and import | Actions with the same check and limits, never safety settings, names left out on request, accessibility left out by default (T51), rooms and things that do not exist here are named (T31) | `exchange.py`, `services.py`, tests |
| **2.7b** Screens | A file out, a file in with a preview before Done | `edit/exchange*.ts` |

2.3b and 2.4 both need the button in the bar: 2.3a makes one place for both. `services.py` belongs to 2.6a in step 1 and to 2.7a in step 2.

A security point of its own in 2.5b: until the panel has read the safety settings, a thing acts as if it is on the list of things that ask first.

The points from the reviews of phase 1 below go to 2.5b (the sensors), 2.5a (a home without areas, the dash) and 2.3a (a long state text).

### Choices for Wouter

| # | Question | Advice of the phase owner |
|---|---|---|
| 1 | Do you want another order of rooms on a phone than on a desktop? (PROJECT.md, section 8, question 1) | **First one order for all your screens.** It is easier to understand, and the format can get one per screen later without losing anything |
| 2 | Where does the house setup happen: in the menu of Home Assistant, or in Snugboard itself at the first visit of the administrator? | **In Snugboard.** You see the result while you choose, and it is the same code as the pencil. The menu of Home Assistant only adds it |
| 3 | Does the pencil change your own dashboard or that of everybody? | **Your own.** An administrator can switch to "for everybody" in the bar before Done |
| 4 | How free is the free colour? | **One accent colour,** next to a few ready-made schemes. Snugboard makes text readable on it. Free backgrounds break contrast quickly |
| 5 | What happens with the settings when somebody removes Snugboard? | **Keep the file.** Installing again brings everything back. The guide says how to remove it |
| 6 | A change on another screen shows within 30 seconds ([0031](../decisions/0031-how-the-panel-gets-settings.md)). Is that quick enough? | **Yes, for now.** At once is possible, but then our code needs an object that also holds the login |

Only 1, 2 and 3 are needed before step 2.

### Speed

- What reads settings is in the first load already. Editing, the words of errors and every menu are on demand, so a visit without editing gets nothing extra except the button.
- The first load has about 1.2 kB of our own code left under its limit (77.5 kB), 1.4 kB in the panel. 2.3a and the button need about half of that (an estimate).
- **The files of the cards are full:** 17 bytes left. 2.5a has to shorten something or ask for a higher limit with a reason.
- `frontend/src/edit/` gets a limit of its own in 2.3a.
- Every package measures old against new on the same machine before it merges.

## Points from reviews of phase 1

- **Sensors on the Security page:** let a person take one off, for example a vibration sensor on a washing machine ([0023](../decisions/0023-floors-and-more-sensors.md)), and say which doors are inside.
- **A long state text:** a state of more than 40 characters is cut, and it can be read in full nowhere.
- **The dash for a room without a sensor** on its tile.
- **A home without areas** has only the page of things without a room.
- **Safety sensors that are gone:** an entity without a registry entry (for example YAML without `unique_id`) disappears from Home Assistant completely when its integration is gone, so the data has no trace of it and a room can look fine without its smoke detector. Let the settings remember which safety sensors a house has, so that a missing one shows as not reporting (contract 1.2, section 5, "The room tile and text that is not a state").

## Security acceptance points

From the [threat model](../security/threat-model.md). Short extra points for the gate:

- Safety settings stay outside import and export, and a normal save cannot remove one. Every save carries its base revision (T46).
- Limits on size, depth and rate; a failed write is reported; a damaged or newer store file never loses a layout (T23, T27, T28).
- System users and inactive users are refused on both layers; a house write is logged without its settings (T21, T24).

## Gate

Question for Wouter: **Is changing something a pleasure?**

The gate opens only after an independent report from Fable and Wouter's explicit approval. Phase 3 does not start before that.
