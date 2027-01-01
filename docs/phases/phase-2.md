# Phase 2: Edit mode

Status: Wouter passed the gate on 2027-01-01 ([0055](../decisions/0055-the-gate-of-phase-2.md)). The phase started on 2026-12-30, and everything in the plan below is built. Fable checked #121, and [the repairs](#found-by-fable-in-the-check-of-121) are in #122. With that on main the phase is finished.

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

## Found by Fable in 2.1

No high finding. The repairs of M1, L2, L3, L5 and L6, and the press on the lamp button of M2, have a test that was seen failing before the repair. L4, the focus of L1 and the pages Lamps and Climate of M2 have tests too, but those were never run on the old code.

| # | What | What we did |
|---|---|---|
| M1 | Code in Home Assistant could change our settings through an answer | An answer is a copy, and so is the order for the first draw |
| M2 | A press just after rooms changed places landed on another room | The tiles take no press for 0.8 seconds, on Home, Lamps and Climate |
| L1 | The focus stayed at the place, not with the room | It stays with the room. When the room is hidden it goes to the title |
| L2 | A removed user could save on an open connection | The user is looked up at every save |
| L3 | A revision could come back after a restore | A revision is a moment ([0034](../decisions/0034-a-revision-is-a-moment.md)) |
| L4 | Names and ids with characters that nobody can see | Refused with `not_visible` |
| L5 | Damaged copies stayed for ever | Gone after 30 days, with a day to look after a long time off |
| L6 | A file put back while Home Assistant runs was overwritten at the next save | 2.1 repaired it only for a reload. Now it is noticed before every write |
| L7 | `not_loaded` was not in the guide | It is |
| L8 | Gaps in the tests | A test for most of them. Not for one that nothing outside can see: after a page is gone, two guards stop the same message. The rest came after step 2, see below |

## Found by Fable in step 2

No high finding. One medium and eight low ones.

| # | What | What we did |
|---|---|---|
| M1 | A person's own size of the text arrived after the first draw. The page jumped, and a press opened another room | The device remembers the last look of a person, and the page takes no press for 0.8 seconds when things still move ([0039](../decisions/0039-the-last-look-on-the-device.md)) |
| L1 | A colour close to red could be chosen | In the package of our own colour picker |
| L2 | An agent can set a red accent | Not changed: chosen in [0037](../decisions/0037-a-colour-of-your-own.md). No state is told by colour alone |
| L3 | A look at an import, without storing it, has no pace | Not now: harmless. One look takes about 1 ms |
| L4 | `base_revision: false` counted as 0 | Refused, in every action and command that takes a revision |
| L5 | A reload of the page while somebody edits does not ask first | Not now: nothing is saved wrongly, and the draft is small |
| L6 | The topics of the repository are not set | Waits for the launch. It is under the questions for Wouter in [STATUS](../STATUS.md) |
| L7 | Two codes were not in the guide, and `AGENTS.md` did not name export and import | They are |
| L8 | Gaps in the tests | A test for each |

## Found by Fable in step 3

Fable checked main at 530a8b5: nothing high, two medium and six low.

| | Finding | What we did |
|---|---|---|
| M1 | Safety settings that were damaged and had no copy came back as empty, without a word. A gate then opened with one tap. The pull request of 2.5b (#109) said that everything asks first after a damaged file: that was wrong | They are "lost" now, also after the next start. Everything asks first and Security says so, until an administrator saved them again. Tried with a missing part, a wrong part, one bad id, a file that is no JSON, and a house where the setup was done |
| M2 | Who changed something for everybody lost their own size of text and contrast meanwhile | They stay. Only the gear shows all of the look for everybody, and the bar says so. The screens are tested at 200 % |
| L1 | Media in a room without light had a ring and no sign that can be seen. So "no state by colour alone" was not true | A small triangle. The same hole was there for a thing that a person chose with "What makes this room light up": it has the dot now |
| L2 | The lamp button of a tile said "Turn off the lights" and left a lamp that asks first | It says so: "not what asks first" |
| L3 | The focus was lost when somebody else saved during the question for less safe | It goes to the first list. Escape is "Go back" |
| L4 | No test for a safety save with an old revision | There is one, with two administrators |
| L5 | A detector that says "Clear" for ten days looks fine, although "When is a state old?" suggests more | The behaviour stays, because many detectors only speak when something changes. The words say that it is no warning, and point to "Must be there" |
| L6 | Waits for the launch | Not done |

## What 2.1 gives the rest

- One format with a place for everything that 2.2 to 2.7 store, and `not_applied` for what is stored but not used yet ([docs/settings.md](../settings.md)).
- One way in for every save, with revisions, limits and errors that name the place.
- `mergeSettings` and `withSettings`: a preview is the same page with a draft, and nothing is sent before Done.
- Safety settings apart from the layers ([0029](../decisions/0029-safety-settings-apart.md)).
- Used already: the order of rooms and hidden rooms.

## Plan for 2.2 to 2.7

Approved by the product owner on 2026-12-30, in this order. Step 2 starts after his word.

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
| **2.3a** Base ([contract](../contracts/2.3a-edit-base.md)) | Saving from the panel: read, draft, save with the revision, ask again at once, and clear words for `conflict`, `read_only` and a panel that is too old (T32). The draft lives outside the page element, because Home Assistant can build that again (0031). Loading the edit file on demand. The things of a page keep their element when the order changes, so a finger or the keyboard stays on the same room | `home/ha/ask-settings.ts`, `socket.ts`, `edit/editor.ts`, `edit/layers.ts`, `edit/edit-bar.ts`, `app/edit.ts`, `pages/home-page.ts` (the list of tiles), words `i18n/edit.ts` |
| **2.3b** Gear menu ([contract](../contracts/2.3b-gear-menu.md)) | Themes, ready-made colour schemes, one accent colour of your own on which text stays readable, text size, contrast, extra labels, less movement, screen type, reset per layer, and the state of the settings file (`problem`) | `edit/gear*.ts`, `design/` (scheme from settings), `app/shell.ts` (the button and the theme) |
| **2.4** Pencil on Home | Shaking tiles that stand still when less movement is asked, drag, buttons as an alternative, hide and show with the words of T13, Done and Cancel. It changes your own dashboard; an administrator can choose "for everybody" before Done | `edit/home*.ts`, `edit/drag.ts` |
| **2.5a** Pencil per room ([contract](../contracts/2.5a-room.md)) | Order, names, hidden things, things from elsewhere, and what makes a room light up | `edit/room*.ts`, `data/model.ts`, `data/room-reading.ts`, `cards/room-state.ts` |
| **2.5b** Safety ([contract](../contracts/2.5b-safety.md)) | Which doors are inside, sensors off the Security page, things that always ask first, sensors that must exist, after how long a state is old. A change that makes the house less safe shows the list and asks | `edit/safety*.ts`, `data/security.ts`, `home/deliberate.ts`, `home/ha/source.ts`, `demo/source.ts` |
| **2.2** Setup ([contract](../contracts/2.2-setup.md)) | First the personal setup at the first visit (needs, not conditions, and the language), then the house setup for the administrator (language, rooms, theme, and T02: does a switch or button open a door or gate?). Both are screens of Snugboard, can be skipped and done again | `edit/setup-page.ts`, `edit/step.ts`, `app/invite.ts`, `app/not-now.ts`, `edit/editor.ts` |
| **2.6a** Check command | `validate` warns about an id that does not exist, and an administrator can write the layer of another user (T50) | `services.py`, `saving.py`, `services.yaml`, tests |
| **2.6b** For agents ([the trial](../reviews/2026-12-31-agent-trial.md)) | `AGENTS.md` and `docs/settings.md` with examples for every key, when to ask, and a trial: a fresh agent does the "done when" with only our documents | `AGENTS.md`, `docs/settings.md` |
| **2.7a** Export and import ([contract](../contracts/2.7a-files.md)) | Actions with the same check and limits, never safety settings, names left out unless asked (T31), accessibility left out by default (T51), rooms and things that do not exist here are named (T31) | `exchange.py`, `services.py`, tests |
| **2.7b** Screens ([contract](../contracts/2.7b-file-page.md)) | A file out, a file in with a preview before Done | `edit/file-page.ts`, `edit/file.ts` |

2.3b and 2.4 both need a button next to the title. The one that starts first makes the place for both. `services.py` belongs to 2.6a in step 1 and to 2.7a in step 2.

A security point of its own in 2.5b: until the panel has read the safety settings, a thing acts as if it is on the list of things that ask first.

The points from the reviews of phase 1 below go to 2.5b (the sensors) and 2.5a (a home without areas, the dash, a long state text). The long text was planned for 2.3a, but it belongs to the card files, and 2.5a changes those.

### Choices

Answered on 2026-12-30. The first four by Wouter ([0032](../decisions/0032-choices-before-the-pencil.md)), the last two by the product owner ([0033](../decisions/0033-settings-stay-and-half-a-minute.md)).

| Question | Answer |
|---|---|
| Whose dashboard does the pencil change? | Your own. An administrator can choose "for everybody" before Done |
| Another order of rooms on a phone? | One order for all screens first. The format must keep allowing one per screen |
| Where is the house setup? | In Snugboard, at the first visit of the administrator. The menu of Home Assistant only adds the integration |
| How free is the colour? | One accent colour of your own, next to a few ready-made schemes. Text stays readable on it |
| What happens with the settings after a removal? | The file stays. The guide says how to remove it |
| A change on another screen within 30 seconds? | Yes, for now. A person's own save shows at once |

### Speed

- What reads settings is in the first load already. Editing, the words of errors and every menu are on demand, so a visit without editing gets nothing extra except the button.
- Our own code in the first load is 79,127 of 79,300 bytes. With 2.5b the words and rules that only the Security page needs moved out of it, with 2.5a the code that opens the history of a card, and with 2.2 the code that opens and closes the editor. The product owner allowed more for the last look of a person on the device ([0039](../decisions/0039-the-last-look-on-the-device.md)): without it the page jumps under a finger. Nothing more fits: a later package that needs the first load has to take something out first.
- **The files of the cards** have 2.1 kB left since 2.3a. The code that keeps things on their own element moved from them to the first load, so `panelBytes` went up by 2.2 kB (and by 0.8 kB more for M2 below) and `restFileBytes` down by 2.1 kB. The limits of the cards did not change.
- A page fetches the words of one language ([0035](../decisions/0035-words-of-one-language.md)). That and shorter files saved 3.8 kB in the first load and 8.2 kB in a page after it. All icons of the cards are one part of 12.5 kB; it could be split per kind of card.
- `frontend/src/edit/` has a limit of its own, 42 kB with the pencil on the home. Only who edits downloads it. Every other screen is a file of its own on top: the gear menu with our own colour picker ([0038](../decisions/0038-our-own-colour-picker.md)) may be 23.2 kB, the safety settings 19.4 kB, the pencil of a room 22.2 kB, the page with the files 17 kB and the setup 32.3 kB (`editPageBytes`). The setup shares the file of the gear menu. A page after the first load may be 71.5 kB, 0.5 kB more for the sign of a silent thing, which left the first load, and 2 kB more for the history code that moved there and for the own order.
- Every package measures old against new on the same machine before it merges.

## Found by Fable in the last check

No high finding. One medium and the low ones that somebody could notice are repaired in one package (#117).

| # | What | Now |
|---|---|---|
| M1 | Damaged safety settings came back from the copy of the first save of that day, and only Repairs said so. A choice of later that day was gone in silence | The newest safety settings have a copy of their own. What came from a copy says so, on Security and in the safety settings, until an administrator saved it once |
| L1 | Saving after the settings were lost was called less safe, while nothing was taken away | Calm words that say what counts from now on |
| L2 | Home said nothing while lamp buttons did nothing | One calm line with the way to Security |
| L3 | An agent could say that the house was set up | The action refuses it |
| L5 | A long place in a file error filled the page | It is cut at 60 characters |
| | The bar took 225 of 844 px on a phone, "Start again" had two names, and the question about doors did not say what a thing is | The bar takes 136 px, one name, and the kind stands under each name |

Left as it is: how often a look at a file may be asked (L4), and the end mark of the address exception.

## Asked by Wouter after he tried the demo

Merged on 2026-12-31 after his yes (#116).

| What | Now |
|---|---|
| The words next to signs stood loose on the tile | Each word stands next to its own sign ([0042](../decisions/0042-order-of-the-setup-and-words-next-to-signs.md)) |
| The setup has to start with the person | First what is easy for you, then the language, then the house ([0042](../decisions/0042-order-of-the-setup-and-words-next-to-signs.md)) |
| There was no way back | "Back" in the setup, and an arrow on every screen behind the gear. With a change that is not kept yet the page asks ([0043](../decisions/0043-a-choice-of-font-and-a-way-back.md)) |
| There was no choice of font | Standard, "Easy to read" and "Round". The files come with the integration ([0043](../decisions/0043-a-choice-of-font-and-a-way-back.md)) |

## Found by Fable in the check of #116 and #117

Ready for the gate. No high finding. The medium one and two low ones are repaired in one package.

| # | What | Now |
|---|---|---|
| M1 | A list in place of a word, such as `"theme": ["grey"]`, gave an error of ours. A settings file with one kept the integration from starting, and a person who is logged in could cause it with four commands | It is refused with `wrong_type`, and every place in the settings is tested with every wrong shape. A second lock: whatever goes wrong while a file is read, the copies are used, or the start is a safe one where every switch asks first |
| L2 | From the second question of the setup two buttons were called "Back" | The arrow is called "Leave the questions" |
| L4 | Three planted mistakes were not noticed by a test | Tests for the list of fonts, for which file belongs to which font, and for "Back" while an answer is being saved |

Not now, and why:

- **Tiles move 27 to 46 px when a chosen font arrives late** (L1), at a text size of 150 to 200 % and after 3 seconds. The room of a word is taken by a font that is only nearly as wide, so a line can break in another place. No press lands wrong: the page takes none for 0.8 seconds.
- **Back of the browser does nothing for a few presses** (L3) after the page was loaded again in the setup. The old entries stay in the browser, and the arrow and the button work.
- **There are 10 bytes left under the limit of our own code in the first load** (L5). The next thing that has to be there needs a smaller part elsewhere, or a higher limit with a reason.
- **Question 1 after "Back" is in the language that was just chosen** and not kept yet. That is the look at a choice, as with colours.
- **Looking at a file over the WebSocket has no pace.** It stores nothing, takes about 1 ms and needs a person who is logged in.

## Points from reviews of phase 1

- **Sensors on the Security page** (done in 2.5b): let a person take one off, for example a vibration sensor on a washing machine ([0023](../decisions/0023-floors-and-more-sensors.md)), and say which doors are inside.
- **A long state text** (done in 2.5a): a state of more than 40 characters was cut, and could be read in full nowhere.
- **The dash for a room without a sensor** on its tile (done in 2.5a).
- **A home without areas** has only the page of things without a room. It has the gear and a pencil on that page since 2.5a.
- **Safety sensors that are gone** (done in 2.5b): an entity without a registry entry (for example YAML without `unique_id`) disappears from Home Assistant completely when its integration is gone, so the data has no trace of it and a room can look fine without its smoke detector. Let the settings remember which safety sensors a house has, so that a missing one shows as not reporting (contract 1.2, section 5, "The room tile and text that is not a state").

## Security acceptance points

From the [threat model](../security/threat-model.md). Short extra points for the gate:

- Safety settings stay outside import and export, and a normal save cannot remove one. Every save carries its base revision (T46).
- Limits on size, depth and rate; a failed write is reported; a damaged or newer store file never loses a layout (T23, T27, T28).
- System users and inactive users are refused on both layers; a house write is logged without its settings (T21, T24).

## Gate

Question for Wouter: **Is changing something a pleasure?**

The gate opens only after an independent report from Fable and Wouter's explicit approval. Phase 3 does not start before that.

**Passed by Wouter on 2027-01-01** ([0055](../decisions/0055-the-gate-of-phase-2.md)).

## Before the gate: the setup looked odd

On 2027-01-01 Wouter looked at the setup. He did not pass the gate yet: he wanted this first. He chose from two designs: a card with an example beside it on a tablet and a computer, and the card alone on a phone ([0046](../decisions/0046-the-setup-is-one-card.md)).

| What he saw | Now |
|---|---|
| Everything at the left, half of the screen empty | One card in the middle |
| Two titles and two ways back | The question is the title, and there is one Back, next to Next |
| Loose choices of different widths, and a tiny tick | Equal pictures, rows with a round mark and rows with a switch, in the gear menu too |
| A bar far below the choices | One wide button at the end of the card, always in sight |
| The invitation as a second bar on the menu | A card above the rooms |

He looked again on the same day and did not approve it yet. Two things are repaired since:

| What he saw | Now |
|---|---|
| A room tile with the pill of the lamp at the left, against the name | The pill is always at the right, and the small signs stand in the row of the name |
| No text smaller than normal | Small, 85 %, as the first of five equal pictures |

He approved it after that, and passed the gate. The tick in the pictures of a choice has a line of its own since.

Found on the way: a room that was hidden already was missing in the question about rooms, so the setup could not bring it back.

## Found by Fable in the check of #121

Good, nothing blocks, and no alarm is lost.

| # | What | Now |
|---|---|---|
| M1 | On a phone the lowest 4 to 6 px of "Alarm" or "Open" on a room tile belonged to the button of the lamp under it. A press there switched the lamps and did not open the room | The lamp sign keeps its button of 44 px and stands a few px lower where it was too near. `warning-press.spec.ts` presses on every other pixel line of the word, at four widths and five sizes of text |
| M2 | With the colours of the system (forced colours) a switch looked the same on and off | The track is filled when it is on, and the knob can be seen at its own side |
| L2 | Three planted mistakes were not noticed: a tile that does not say "Old data" or "Offline" to a screen reader, Escape in the less-safe question that also leaves the setup, and no pause after things moved | Tests for the first two. Two tests of the Security page and the new look catch the third already |
| L3 | The rooms move once when the settings answer late | It stays: presses are held. The [contract](../contracts/2.2-setup.md) says exactly what happens |
| L4 | Escape did nothing in an empty search box | It leaves the setup. In a box with text it empties the box |

Not now:

- **L1**: back of the browser on the first question does not ask about a choice that is not kept ([#123](https://github.com/wouterdamman/snugboard/issues/123)).
- **L5**: "Unavailable" breaks inside the word at 200 % on a tile of 150 px ([#124](https://github.com/wouterdamman/snugboard/issues/124)).
- **With the colours of the system** the current page in the navigation has no mark that can be seen, a pressed button on a card (a mode, a period of the history) differs only in the weight of its word, and the thick slider shows its handle without its track. A screen reader hears all three. Repaired in phase 3: the word of the current page and of a pressed button has a line under it there, and the slider has an edge and its filled part.
